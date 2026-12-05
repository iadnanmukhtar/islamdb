import { onSessionReady } from "../account/google-sign-in";
import { createSignal, For, Show } from "solid-js";
import { auth, type Row } from "../../shared/data";
import { memory, reviewAction, stages } from "./review-session";
import { HelpLink } from "../../shared/help-link";
import { ReviewLauncher } from "./review-launcher";

export function createPracticeAssessment(
  page: number,
  refs: string[],
  surahs: number[],
) {
  const [rows, setRows] = createSignal<Row[]>([]),
    [surahStates, setSurahStates] = createSignal<Row[]>([]);
  const [signed, setSigned] = createSignal(false);
  const action = reviewAction();
  async function refresh() {
    const result = await memory(
      "/ayahs?refs=" + encodeURIComponent(refs.join(",")),
    );
    setRows(result.ayahs ?? []);
    if (surahs.length)
      setSurahStates(
        (await memory("/surahs/states?surahs=" + surahs.join(","))).surahs,
      );
  }
  onSessionReady(() => {
    if (auth()) {
      setSigned(true);
      void action.run(refresh);
    }
  });
  const record = (ref: string) =>
    rows().find((r) => r.surah_number + ":" + r.ayah_number === ref);
  function saveAyah(reference: string, state: string) {
    return action.run(async () => {
      try {
        await memory(
          "/ayahs/" + reference.replace(":", "/") + "/state",
          "PUT",
          {
            lifecycle_state: state,
            expected_version: record(reference)?.row_version,
          },
        );
      } finally {
        await refresh();
      }
    });
  }
  function Picker(p: { surah?: number }) {
    const state = () =>
      p.surah
        ? surahStates().find((r) => r.surah_number === p.surah)?.uniform_state
        : rows().every((r) => r.lifecycle_state === rows()[0]?.lifecycle_state)
          ? rows()[0]?.lifecycle_state
          : "mixed";
    async function save(next: string) {
      const route = p.surah ? "/surahs/" + p.surah : "/pages/" + page;
      try {
        await memory(route + "/state", "PUT", {
          lifecycle_state: next,
        });
      } finally {
        await refresh();
      }
    }
    return (
      <Show when={signed() && rows().length}>
        <select
          class="mudhakkir-state-picker"
          aria-label={
            "Memorization state for " +
            (p.surah ? "surah " + p.surah : "page " + page)
          }
          disabled={action.busy()}
          value={state() || "mixed"}
          onChange={(e) => {
            const next = e.currentTarget.value;
            e.currentTarget.value = state() || "mixed";
            void action.run(() => save(next));
          }}
        >
          <For each={["mixed", ...Object.keys(stages)]}>
            {(s) => {
              const current = () => s === (state() || "mixed");
              const allowed = () =>
                state() === "later"
                  ? ["learning", "weak", "review", "core"].includes(s)
                  : ["core", "suspended", "later"].includes(s);
              return (
                <option
                  value={s}
                  selected={current()}
                  hidden={!current() && !allowed()}
                  disabled={!current() && !allowed()}
                >
                  {s === "mixed"
                    ? "Mixed"
                    : s === "learning" && !current()
                      ? "Learn"
                      : stages[s]}
                </option>
              );
            }}
          </For>
        </select>
      </Show>
    );
  }
  return {
    record,
    saveAyah,
    busy: action.busy,
    message: action.message,
    Picker,
    Footer: () => (
      <>
        <div class="mudhakkir-launch-actions">
          <a class="btn btn-outline-secondary btn-sm" href="/quran/review">
            <i class="bi bi-bar-chart-line" aria-hidden="true" /> Progress
          </a>{" "}
          <ReviewLauncher mode="page" page={page} label="Mudhakkir" />
        </div>
        <aside class="mudhakkir-page-summary">
          <header>
            <h2>
              Page memorization{" "}
              <small>{rows().length ? refs.length + " āyāt" : "—"}</small>
            </h2>
            <Picker /> <HelpLink guide="mudhakkir" label="How it works" text class="btn btn-sm btn-outline-secondary" />
          </header>
          <div class="mudhakkir-state-legend">
            <For each={Object.entries(stages)}>
              {([s, label]) => (
                <span class={"ux-pill mudhakkir-stage-" + s}>
                  {label}{" "}
                  {signed() &&
                    rows().filter((r) => r.lifecycle_state === s).length}
                </span>
              )}
            </For>
          </div>
        </aside>
        <p role="status">{action.message()}</p>
      </>
    ),
  };
}
