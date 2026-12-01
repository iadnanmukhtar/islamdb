import { createMemo, createUniqueId, createSignal, For, Show } from "solid-js";
import { auth } from "../../shared/data";
import { promptGoogleSignIn } from "../account/google-sign-in";
import { loadDrawerNavigation } from "../quran/quran-navigation-data";
import { memory, reviewAction, startReview } from "./review-session";

function searchText(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}|ـ/gu, "")
    .toLowerCase()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[’'ʼ-]/g, "")
    .trim();
}

export function ReviewLauncher(p: {
  mode: "page" | "passage" | "surah" | "onboarding";
  page?: number;
  reference?: string;
  label: string;
  bindOpen?: (open: () => void) => void;
}) {
  let dialog!: HTMLDialogElement;
  const [catalog, setCatalog] =
    createSignal<Awaited<ReturnType<typeof loadDrawerNavigation>>>();
  const catalogId = createUniqueId();
  const [query, setQuery] = createSignal(""),
    [unit, setUnit] = createSignal("ayah"),
    [forward, setForward] = createSignal(false);
  const [selected, setSelected] = createSignal<number>();
  let input!: HTMLInputElement;
  const [expanded, setExpanded] = createSignal(false);
  const [active, setActive] = createSignal(-1);
  const [invalid, setInvalid] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const matches = createMemo(() => {
    const term = searchText(query());
    return (
      catalog()
        ?.surahs.filter((s) =>
          [String(s.num), s.name, s.arabic, ...(s.aliases || [])].some(
            (label) => searchText(label).includes(term),
          ),
        )
        .slice(0, 12) ?? []
    );
  });
  const showOptions = () => expanded() && matches().length > 0;
  function choose(index: number) {
    const surah = matches()[index];
    if (!surah) return;
    setSelected(surah.num);
    setQuery(surah.num + ". " + surah.name);
    setExpanded(false);
    setInvalid(false);
    setActive(-1);
  }
  function navigate(event: KeyboardEvent) {
    if (event.key === "Escape" && expanded()) {
      event.preventDefault();
      event.stopPropagation();
      setExpanded(false);
    } else if (event.key === "Enter" && showOptions() && active() >= 0) {
      event.preventDefault();
      choose(active());
    } else if (
      ["ArrowDown", "ArrowUp"].includes(event.key) &&
      matches().length
    ) {
      event.preventDefault();
      setExpanded(true);
      const last = matches().length - 1;
      const index =
        event.key === "ArrowDown"
          ? Math.min(active() + 1, last)
          : active() < 0
            ? last
            : Math.max(0, active() - 1);
      setActive(index);
      document
        .getElementById(catalogId + "-option-" + index)
        ?.scrollIntoView({ block: "nearest" });
    }
  }
  const usesSurahPicker = () => p.mode === "onboarding" || p.mode === "surah";
  const action = reviewAction();
  async function submit() {
    if (usesSurahPicker() && !selected()) {
      input.focus();
      setExpanded(false);
      setInvalid(true);
      return;
    }
    if (!auth()) {
      await promptGoogleSignIn();
      throw Error("Sign in to begin a review.");
    }
    const choice = catalog()?.surahs.find((s) => s.num === selected());
    if ((p.mode === "onboarding" || p.mode === "surah") && !choice)
      throw Error("Choose a surah from the suggestions.");
    if (p.mode === "onboarding" && choice) {
      setSaving(true);
      try {
        await memory("/onboarding", "POST", {
          learning_surah: choice.num,
          learning_ayah_count: choice.ayahs,
        });
        await startReview({ mode: "regular" });
      } finally {
        setSaving(false);
      }
    } else
      await startReview({
        mode: p.mode,
        pageNumber: p.page,
        startRef: p.reference,
        surahNumber: choice?.num,
        reviewType: "all",
        reviewUnit: unit(),
        continueForward: forward(),
      });
  }
  function open() {
    setQuery("");
    setSelected(undefined);
    setUnit("ayah");
    setForward(false);
    setInvalid(false);
    setActive(-1);
    setExpanded(false);
    dialog.showModal();
    if (usesSurahPicker()) input.focus();
    if (p.mode === "surah" || p.mode === "onboarding")
      void action.run(async () => {
        setCatalog(await loadDrawerNavigation());
      });
  }
  p.bindOpen?.(open);
  return (
    <>
      <Show when={!p.bindOpen}>
        <button
          class="btn btn-sm btn-primary"
          onClick={() => {
            open();
          }}
        >
          <Show
            when={p.mode === "onboarding"}
            fallback={<i aria-hidden="true" class="bi bi-arrow-repeat" />}
          >
            <span aria-hidden="true">✦</span>
          </Show>{" "}
          {p.label}
        </button>
      </Show>
      <dialog
        ref={dialog}
        class="ui-dialog mudhakkir-dialog mudhakkir-dashboard-dialog"
        classList={{ "mudhakkir-onboarding": p.mode === "onboarding" }}
        aria-labelledby={catalogId + "-title"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void action.run(submit);
          }}
        >
          <header class="modal-header">
            <h2 class="modal-title fs-5" id={catalogId + "-title"}>
              {p.mode === "onboarding"
                ? "Get started memorizing"
                : "Start Review"}
            </h2>
            <button
              type="button"
              class="btn-close"
              aria-label="Close"
              onClick={() => dialog.close()}
            />
          </header>
          <div class="modal-body">
            <Show when={usesSurahPicker()}>
              <Show when={p.mode === "onboarding"}>
                <p class="fw-bold mb-1">What surah do you want to memorize?</p>
                <p class="small text-muted">Choose one surah to begin with.</p>
              </Show>
              <label class="form-label" for={catalogId + "-input"}>
                {p.mode === "onboarding" ? "Surah to memorize" : "Surah"}
              </label>
              <div class="mudhakkir-onboarding-search">
                <input
                  ref={input}
                  id={catalogId + "-input"}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-controls={catalogId}
                  aria-expanded={showOptions()}
                  aria-invalid={invalid()}
                  aria-activedescendant={
                    showOptions() && active() >= 0
                      ? catalogId + "-option-" + active()
                      : undefined
                  }
                  class="form-control"
                  classList={{ "is-invalid": invalid() }}
                  type="search"
                  autocomplete="off"
                  autocapitalize="none"
                  spellcheck={false}
                  placeholder="Type a surah name or number"
                  value={query()}
                  onFocus={() => setExpanded(true)}
                  onBlur={() => setExpanded(false)}
                  onKeyDown={navigate}
                  onInput={(e) => {
                    setQuery(e.currentTarget.value);
                    setSelected(undefined);
                    setInvalid(false);
                    setActive(-1);
                    setExpanded(true);
                  }}
                />
                <ul
                  id={catalogId}
                  role="listbox"
                  aria-label="Surah suggestions"
                  hidden={!showOptions()}
                  class="dropdown-menu mudhakkir-onboarding-results"
                >
                  <For each={matches()}>
                    {(s, i) => (
                      <li
                        id={catalogId + "-option-" + i()}
                        role="option"
                        aria-selected={i() === active()}
                        class="dropdown-item"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => choose(i())}
                      >
                        <strong>
                          {s.num}. {s.name}
                        </strong>
                        <small>
                          <span lang="ar" dir="rtl">
                            {s.arabic}
                          </span>
                          {s.ayahs} āyāt
                        </small>
                      </li>
                    )}
                  </For>
                </ul>
              </div>
              <p class="small text-muted mb-0" role="status">
                {invalid()
                  ? "Choose a surah from the suggestions."
                  : saving()
                    ? "Saving your starting point and preparing your review…"
                    : action.message()}
              </p>
            </Show>
            <Show when={p.mode !== "onboarding"}>
              <Show when={!usesSurahPicker()}>
                <p>
                  Starting from{" "}
                  {p.mode === "page"
                    ? "Mushaf page " + p.page
                    : "Quran " + p.reference}
                </p>
              </Show>
              <fieldset>
                <legend>How much would you like to review?</legend>
                <label>
                  <input
                    type="radio"
                    name="duration"
                    checked={!forward()}
                    onChange={() => setForward(false)}
                  />{" "}
                  Until this {p.mode} is complete
                </label>
                <label>
                  <input
                    type="radio"
                    name="duration"
                    checked={forward()}
                    onChange={() => setForward(true)}
                  />{" "}
                  Until I end the session
                </label>
              </fieldset>
              <fieldset>
                <legend>How would you like to review?</legend>
                <label>
                  <input
                    type="radio"
                    name="unit"
                    checked={unit() === "ayah"}
                    onChange={() => setUnit("ayah")}
                  />{" "}
                  Āyah by āyah
                </label>
                <label>
                  <input
                    type="radio"
                    name="unit"
                    checked={unit() === "passage"}
                    onChange={() => setUnit("passage")}
                  />{" "}
                  Passage by passage
                </label>
              </fieldset>
            </Show>
            <Show when={!usesSurahPicker() && action.message()}>
              <p role="status">{action.message()}</p>
            </Show>
          </div>
          <footer class="modal-footer">
            <button
              type="button"
              class="btn btn-outline-secondary"
              onClick={() => dialog.close()}
            >
              Cancel
            </button>{" "}
            <button class="btn btn-primary" disabled={action.busy()}>
              Start Review
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
