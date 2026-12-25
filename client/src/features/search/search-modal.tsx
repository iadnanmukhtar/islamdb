import { visibleSearchParams } from "./search-params";
import { onTranslationSession } from "../account/google-sign-in";
import { defaultTranslationAlias } from "../../../../shared/quran-translation";
import { dictionaryKey, isIlYasin } from "../../../../shared/dictionary-key";
import { dictionaryPath, dictionarySearch } from "../quran/dictionary-data";
import { readerHref } from "../../shared/reader-link";
import { RecentSearches } from "./recent-searches";
import { CountPill } from "../../shared/count-pill";
import { DialogHeading } from "../../shared/dialog-heading";
import {
  For,
  Show,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
} from "solid-js";
import { useBeforeLeave, useLocation, useNavigate } from "@solidjs/router";
import sanitize from "sanitize-html";
import { json, type Row } from "../../shared/data";
import { toggleFilter, SearchFilters, sources, broad, quranSources, type Section, type Filter } from "./search-filters";
import { devicePreferences } from "../settings/preferences";
import "./search-modal.css";

function suggestionLines(row: Row) {
  const content = document.createElement("template");
  content.innerHTML = sanitize(row.fragment || row.label || "", {
    allowedTags: ["mark", "i", "b", "em", "strong"],
    allowedAttributes: {},
  });
  const walker = document.createTreeWalker(content.content, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  range.selectNodeContents(content.content);
  let lang: "en" | "ar" | undefined;
  const lines: { lang: string; html: string }[] = [];
  function append() {
    const part = document.createElement("div");
    part.append(range.cloneContents());
    lines.push({ lang: lang ?? (row.lang === "ar" ? "ar" : "en"), html: part.innerHTML });
  }
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const word of node.textContent!.matchAll(/\p{Script=Arabic}+|\p{Script=Latin}+/gu)) {
      const next = /\p{Script=Arabic}/u.test(word[0]) ? "ar" : "en";
      if (lang && lang !== next) {
        range.setEnd(node, word.index);
        append();
        range.setStart(node, word.index);
      }
      lang = next;
    }
  }
  range.setEnd(content.content, content.content.childNodes.length);
  append();
  return lines;
}

export function SearchModal(p: {
  bind: (open: (quranScope?: boolean, editResults?: boolean) => void) => void;
  onLabel: (label: string) => void;
}) {
  const loc = useLocation(),
    go = useNavigate();
  let dialog!: HTMLDialogElement, input!: HTMLInputElement;
  const [active, setActive] = createSignal(false),
    [loaded, setLoaded] = createSignal(false);
  const [catalog, { refetch }] = createResource(
    loaded,
    () => json("/search/filters") as Promise<Section[]>,
  );
  onTranslationSession(() => { if (loaded()) void refetch(); });
  const sections = () => (catalog.error ? [] : catalog() || []);
  const [selected, setSelected] = createSignal<Filter[]>([]);
  const [expanded, setExpanded] = createSignal(false),
    [find, setFind] = createSignal("");
  const [term, setTerm] = createSignal(""),
    [area, setArea] = createSignal("hadith");
  const [bookMode, setBookMode] = createSignal(false),
    [focused, setFocused] = createSignal(false);
  const [query, setQuery] = createSignal(""),
    [index, setIndex] = createSignal(-1);
  const [dismissed, setDismissed] = createSignal(false);
  const [feedback, setFeedback] = createSignal("");
  let submission = 0;
  const suggestionUrl = () => query() || false;
  const loadPart = async (url: string, part: "catalog" | "index") =>
    (await json(url + "&part=" + part)).items as Row[];
  const [catalogMatches] = createResource(suggestionUrl, url => loadPart(url, "catalog"));
  const [indexMatches] = createResource(suggestionUrl, url => loadPart(url, "index"));
  const dictionaryTerm = () => {
    // Full-screen search selects a Mushaf page. Other scopes must include
    // Quran text for a dictionary entry to be a valid result.
    const filters = selected();
    if (bookMode() || filters.some(f => f.field === "category" ||
        (["book", "corpus"].includes(f.field) && f.value !== "quran"))) return false;
    const sources = filters.filter(f => f.field === "b" || f.field === "tafsir");
    if (sources.length && !sources.some(f => f.field === "b" && f.value === "quran")) return false;
    const q = term().trim();
    return query() && (/^[\p{L}\p{M}]+$/u.test(q) || isIlYasin(dictionaryKey(q))) ? q : false;
  };
  const [dictionary] = createResource(dictionaryTerm, async q => {
    const { items, dictionaryName } = await dictionarySearch(q);
    return items.map(match => ({ label: match.headword, url: match.path || dictionaryPath(match.word),
      lang: "ar", type: "Dictionary", metadata_en: [dictionaryName, match.part, match.gloss].filter(Boolean).join(" · ") }));
  });
  const items = createMemo(() => {
    if (!query()) return [];
    const word = dictionaryTerm() && !dictionary.loading && !dictionary.error && dictionary();
    const first: Row[] = word || [];
    if (catalogMatches.loading) return first;
    const catalogRows = catalogMatches.error ? [] : catalogMatches() || [];
    const indexRows = indexMatches.loading || indexMatches.error ? [] : indexMatches() || [];
    const unique = new Map<string, Row>();
    for (const row of [...first, ...catalogRows, ...indexRows]) {
      const href = destination(row);
      if (!unique.has(href)) unique.set(href, row);
    }
    return [...unique.values()];
  });
  const isQuran = () => /^\/quran(?:[:/]|$)/.test(loc.pathname);
  const params = () => visibleSearchParams(loc.search);
  const isResult = () =>
    ["/", "/quran"].includes(loc.pathname) && params().has("q");
  const allOptions = createMemo(() => [
    ...broad,
    ...sections().flatMap((g) =>
      g.options.map((o) => ({ ...o, field: g.field })),
    ),
  ]);
  const has = (field: string, value: string) =>
    selected().some((f) => f.field === field && f.value === value);
  const [displayedBook, setDisplayedBook] = createSignal<Filter>();
  const [readerWork, setReaderWork] = createSignal("");
  const current = createMemo(() => {
    if (isResult()) return;
    const path = loc.pathname;
    return (
      displayedBook() || allOptions().find(
        (o) =>
          o.path &&
          (path === o.path ||
            path.startsWith(o.path + "/") ||
            path.startsWith(o.path + ":")),
      ) ||
      allOptions().find(
        (o) => o.field === "tafsir" && o.value === readerWork(),
      ) ||
      (path === "/quran" || path.startsWith("/quran/page/") ? broad[0] :
        path.startsWith("/quran/translations/") ? { ...broad[0], label: "quran" } : undefined)
    );
  });
  const quranScopeFilters = broad.filter(f => f.value === "quran" || f.value === "translations");
  const scope = () =>
    !selected().length
      ? "all"
      : selected().length === 2 && has("b", "quran") && has("b", "translations")
        ? "quran"
        : selected().length === 1 && broad.some((o) => has("b", o.value))
          ? selected()[0].value
          : "custom";
  const placeholder = () =>
    bookMode()
      ? "Search Quran"
      : current() &&
          selected().length === 1 &&
          has(current()!.field, current()!.value)
        ? "Search within " + current()!.label
        : "Search the library";
  const storageKey = () => "hadithdb.commandSearch.term." + area();
  function remember() {
    if (!bookMode()) {
      p.onLabel(term() || placeholder());
      try {
        sessionStorage.setItem(storageKey(), term());
      } catch {}
    }
  }
  function choose(filters: Filter[]) {
    setDismissed(false);
    setSelected(filters);
    setArea(
      filters.length &&
        filters.every(
          (f) => f.field === "tafsir" || quranSources.includes(f.value),
        )
        ? "quran"
        : "hadith",
    );
    remember();
  }
  function pick(value: string) {
    choose(
      broad.filter(
        (f) =>
          f.value === value ||
          (value === "quran" && f.value === "translations"),
      ),
    );
    requestAnimationFrame(() => { if (dialog.open) input.focus(); });
  }
  function toggle(option: Filter, section?: string) {
    choose(toggleFilter(selected(), sections(), option, section));
  }
  let previousLocation = "";
  let libraryTerm = "";
  function open(quranScope = false, editResults = false) {
    if (dialog.open) {
      input.focus();
      return;
    }
    const reader = document.querySelector<HTMLElement>("[data-search-book]")?.dataset;
    setDisplayedBook(reader?.searchBook && reader.searchBookField ? {
      field: reader.searchBookField, value: reader.searchBook,
      label: reader.searchBookLabel || reader.searchBook,
    } : undefined);
    const study = /^\/quran(?:[:/]\d)/.test(loc.pathname);
    setReaderWork(
      study
        ? document.querySelector<HTMLElement>("[data-reader-quran-book]")
            ?.dataset.readerQuranBook ||
            devicePreferences().translations?.preferredAlias ||
            defaultTranslationAlias
        : "",
    );
    setLoaded(true);
    if (catalog.error) void refetch();
    const key = loc.pathname + loc.search;
    setBookMode(!!document.querySelector(".quran-mushaf-book[open]"));
    const reset = previousLocation !== key || editResults;
    if (reset) {
      const filters: Filter[] = [];
      if (isResult()) {
        for (const field of ["b", "tafsir", "book", "category", "corpus"])
          for (const value of params().getAll(field))
            filters.push({ field, value, label: value });
        if (!filters.length && isQuran()) filters.push(...broad.filter(f => quranSources.includes(f.value)));
      } else if (isQuran()) {
        filters.push(...quranScopeFilters);
      }
      setSelected(filters);
      setArea(isQuran() ? "quran" : "hadith");
      setExpanded(false);
      setFind("");
      previousLocation = key;
    }

    if (quranScope && !bookMode()) {
      setSelected(quranScopeFilters);
      setArea("quran");
    }
    let saved = "";
    try {
      saved = sessionStorage.getItem(storageKey()) || "";
    } catch {}
    setFeedback("");
    const pageTerm = isResult() ? params().get("q") || "" : "";
    if (quranScope || bookMode()) {
      if (reset) setTerm(pageTerm);
    } else {
      setTerm(isResult() && reset ? pageTerm : saved);
    }
    if (bookMode()) libraryTerm = term();
    else remember();
    setDismissed(false);
    setActive(true);
    dialog.showModal();
    input.focus();
  }
  p.bind(open);
  useBeforeLeave(() => {
    previousLocation = "";
    if (dialog.open) dialog.close();
  });
  const returnMode = () =>
    /^\/quran\/(page|review)(\/|$)/.test(loc.pathname)
      ? "mushaf"
      : loc.pathname.startsWith("/quran/tafsir/")
        ? "tafsir"
        : /^\/quran\/(?:[^/]+\/)?(?:\d+|quran:\d+:\d+)(?:\/|$)/.test(loc.pathname)
          ? "study"
          : params().get("mode");
  const tafsirMode = () =>
    loc.pathname.match(/^\/quran\/tafsir\/([^/]+)/)?.[1] ||
    params().get("tafsirMode");
  function searchParams() {
    const query = new URLSearchParams();
    if (area() === "quran" && returnMode()) query.set("mode", returnMode()!);
    if (area() === "quran" && tafsirMode())
      query.set("tafsirMode", tafsirMode()!);
    query.set("q", term().trim());
    for (const field of selected()) query.append(field.field, field.value);
    return query;
  }
  function suggestionParams() {
    const query = searchParams();
    if (area() === "quran" && query.has("tafsir") && !query.has("b"))
      query.append("b", "tafsir");
    query.set("area", area());
    return query;
  }
  createEffect(() => {
    const q = term().trim();
    setIndex(-1);
    setQuery("");
    if (dismissed() || !active() || !focused() || q.length < 2) return;
    const url = bookMode()
      ? "/reader/quran/mushaf-search?" + new URLSearchParams({ q })
      : "/search/suggestions?" + suggestionParams();
    const timer = setTimeout(() => {
      setQuery(url);
    }, 180);
    onCleanup(() => clearTimeout(timer));
  });
  const [popupStyle, setPopupStyle] = createSignal({});
  createEffect(() => {
    if (!items().length) return;
    const position = () => {
      const box = input.closest(".command-search-input-wrap")!.getBoundingClientRect(),
        parent = dialog.getBoundingClientRect();
      setPopupStyle({
        left: box.left - parent.left + "px",
        top: box.bottom - parent.top + "px",
        width: box.width + "px",
      });
    };
    position();
    const shell = dialog.firstElementChild!;
    const resize = new ResizeObserver(position);
    resize.observe(shell);
    shell.addEventListener("scroll", position);
    onCleanup(() => {
      resize.disconnect();
      shell.removeEventListener("scroll", position);
    });
  });
  function destination(row: Row) {
    if (row.is_quran && (bookMode() || area() === "quran")) {
      if (returnMode() === "mushaf" && row.mushaf_page)
        return (
          "/quran/page/" +
          row.mushaf_page +
          "?ayah=" +
          String(row.ref).replace(/^quran:/, "")
        );
      if (returnMode() === "tafsir" && tafsirMode() && row.type === "Ayah")
        return "/quran/tafsir/" + tafsirMode() + "/" + row.ref;
    }
    // The study reader selects its displayed translation from the route.
    if (row.type === "Translation" && row.url?.includes("?")) {
      const url = new URL(row.url, "http://localhost");
      const alias = url.searchParams.get("translation");
      if (alias && /^\/quran:\d+:\d+(?:-\d+)?$/.test(url.pathname))
        return "/quran/" + encodeURIComponent(alias) + url.pathname;
    }
    return row.url;
  }
  function follow(row: Row) {
    dialog.close();
    if (bookMode() && row.type !== "Mushaf") {
      const detail = {
        page: Number(row.mushaf_page),
        ref: String(row.ref)
          .replace(/^quran:/, "")
          .split("-")[0],
      };
      if (
        !window.dispatchEvent(
          new CustomEvent("islamdb-mushaf-match", { detail, cancelable: true }),
        )
      )
        return;
    }
    go(destination(row));
  }
  function submit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
    e.preventDefault();
    if (!term().trim()) return;
    const row = items()[index()] || (bookMode() && items()[0]);
    if (row) {
      follow(row);
      return;
    }
    if (bookMode()) {
      const original = term();
      const request = ++submission;
      const url =
        "/reader/quran/mushaf-search?" + new URLSearchParams({ q: original });
      void json(url)
        .then((response) => {
          if (!dialog.open || request !== submission) return;
          if (response.items?.[0]) follow(response.items[0]);
          else setFeedback("No matching ayah or surah found.");
        })
        .catch(() => {
          if (dialog.open && request === submission) setFeedback("Search could not load. Try again.");
        });
      return;
    }
    const results = new URL(e.currentTarget.action);
    for (const [name, value] of new FormData(e.currentTarget)) {
      if (typeof value === "string")
        results.searchParams.append(name, name === "q" ? value.trim() : value);
    }
    remember();
    dialog.close();
    go(results.pathname + results.search);
  }
  const label = (f: Filter) =>
    allOptions().find((o) => o.value === f.value && o.field === f.field)
      ?.label || f.label;
  return (
    <dialog
      ref={dialog}
      id="command-search-dialog"
      class="command-search-dialog"
      aria-labelledby="command-search-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          if (!bookMode() && items().length) setDismissed(true);
          else dialog.close();
        }
      }}
      onClose={() => {
        if (dialog.open) return;
        submission++;
        if (bookMode()) setTerm(libraryTerm);
        setActive(false);
        setFocused(false);
      }}
      onClick={(e) => {
        if (e.target === dialog) dialog.close();
      }}
    >
      <div class="command-search-shell">
        <DialogHeading titleId="command-search-title" closeLabel="Close search" onClose={() => dialog.close()}>
          {bookMode() ? "Search Quran" : "Search the library"}
        </DialogHeading>
        <form method="get" action={area() === "quran" ? "/quran" : "/"} onSubmit={submit}>
          <Show when={area() === "quran" && returnMode()}>
            {mode => <input type="hidden" name="mode" value={mode()} />}
          </Show>
          <Show when={area() === "quran" && tafsirMode()}>
            {alias => <input type="hidden" name="tafsirMode" value={alias()} />}
          </Show>
          <div class="command-search-input-wrap">
            <Show when={!bookMode()} fallback={<span class="command-search-book-scope">Quran</span>}>
              <select
                class="command-search-scope"
                aria-label="Search scope"
                onChange={(e) => pick(e.currentTarget.value)}
              >
                <option value="all" selected={scope() === "all"}>
                  All
                </option>
                <For each={sources}>
                  {([value, name, display]) => (
                    <option value={value} selected={scope() === value}>
                      {display || name}
                    </option>
                  )}
                </For>
                <option
                  value="custom"
                  hidden
                  disabled
                  selected={scope() === "custom"}
                >
                  Filtered
                </option>
              </select>
            </Show>
            <div class="command-search-query">
              <input
                class="form-control command-search-input"
                ref={input}
                type="search"
                name="q"
                aria-label={placeholder()}
                placeholder={placeholder()}
                dir={
                  /^[\s\u200e\u200f]*[\u0600-\u06ff]/.test(term())
                    ? "rtl"
                    : "ltr"
                }
                autocomplete="off"
                autocapitalize="none"
                spellcheck={false}
                value={term()}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onInput={(e) => {
                  submission++;
                  setFeedback("");
                  setDismissed(false);
                  setTerm(e.currentTarget.value);
                  remember();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                    return;
                  }
                  const count = items().length;
                  if (count && ["ArrowDown", "ArrowUp"].includes(e.key)) {
                    e.preventDefault();
                    setIndex((i) =>
                      e.key === "ArrowDown"
                        ? (i + 1) % count
                        : i <= 0
                          ? count - 1
                          : i - 1,
                    );
                    dialog
                      .querySelector(".command-search-match.current")
                      ?.scrollIntoView({ block: "nearest" });
                  }
                }}
              />
            </div>
            <Show when={!bookMode()}>
              <button
                class="btn command-search-funnel-toggle"
                data-action-count={selected().length}
                type="button"
                aria-label="Search filters"
                classList={{ active: expanded() }}
                aria-controls="command-search-filters"
                aria-expanded={expanded()}
                onClick={() => setExpanded(!expanded())}
              >
                <i class="bi bi-funnel" />
                <CountPill class={"command-search-filter-count" + (selected().length ? "" : " is-empty")}>{selected().length}</CountPill>
              </button>
            </Show>
          </div>

          <For each={selected()}>
            {filter => <input type="hidden" name={filter.field} value={filter.value} />}
          </For>
          <Show when={!bookMode()}>
            <Show when={active()}>
              <RecentSearches onSelect={() => dialog.close()} />
            </Show>
            <Show when={current() && (selected().length !== 1 || !has(current()!.field, current()!.value))}>
              <button
                type="button"
                class="btn btn-sm btn-outline-secondary command-search-book-shortcut"
                onClick={() => {
                  choose([current()!]);
                  input.focus();
                }}
              >
                <i class="bi bi-book" /> Search within {current()!.label}
              </button>
            </Show>
            <Show when={scope() === "custom"}>
              <div class="command-search-selected">
                <span class="command-search-selected-label">
                  Current filters
                </span>
                <div class="command-search-pills">
                  <For each={selected()}>
                    {(f) => (
                      <button
                        type="button"
                        class="ux-pill ux-pill-removable"
                        aria-label={"Remove " + label(f) + " filter"}
                        onClick={() => toggle(f)}
                      >
                        {label(f)}
                      </button>
                    )}
                  </For>
                  <button
                    type="button"
                    class="ux-text-action"
                    onClick={() => choose([])}
                  >
                    Clear all
                  </button>
                </div>
              </div>
            </Show>
            <div
              hidden={!expanded()}
              id="command-search-filters"
              class="command-search-combined-filters"
            >
              <SearchFilters sections={sections()} find={find()} setFind={setFind} has={has} toggle={toggle}
                error={catalog.error} retry={() => refetch()} />
            </div>
          </Show>
          <Show when={bookMode() && feedback()}>
            <p role="status">{feedback()}</p>
          </Show>
          <p class="command-search-hint mb-0">
            Start typing for suggestions. Use <kbd>↑</kbd>
            <kbd>↓</kbd> to move and <kbd>Enter</kbd> to open.
          </p>
        </form>
      </div>
      <Show when={items().length}>
        <div
          class="command-search-suggestions"
          style={popupStyle()}
          onMouseDown={(e) => e.preventDefault()}
        >
          <For each={items()}>
            {(row, i) => (
              <a
                class="command-search-match"
                classList={{ current: index() === i() }}
                href={readerHref(destination(row))}
                lang={row.lang === "ar" ? "ar" : "en"}
                dir={row.lang === "ar" ? "rtl" : "ltr"}
                onClick={(e) => {
                  if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                    e.preventDefault();
                    follow(row);
                  }
                }}
              >
                <For each={suggestionLines(row)}>
                  {line => <span
                    class="command-search-fragment"
                    lang={line.lang}
                    dir={line.lang === "ar" ? "rtl" : "ltr"}
                    classList={{ "command-search-name": ["Book", "Surah", "Mushaf"].includes(row.type) }}
                    innerHTML={line.html}
                  />}
                </For>
                <small classList={{ "command-search-metadata-lines": !!row.metadata_lines?.length }}>
                  <For each={row.metadata_lines?.length ? row.metadata_lines : [
                    { lang: "ar", text: row.lang === "ar" && row.metadata_ar },
                    { lang: "en", text: row.metadata_en },
                  ]}>
                    {(line: Row) => <Show when={line.text}>
                      <span lang={line.lang === "ar" ? "ar" : "en"} dir={line.lang === "ar" ? "rtl" : "ltr"}>{line.text}</span>
                    </Show>}
                  </For>
                </small>
              </a>
            )}
          </For>
        </div>
      </Show>
    </dialog>
  );
}
