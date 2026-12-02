import { PageMetadata } from "../../shared/page-metadata";
import { SelectedFilterPills } from "../../shared/selected-filter-pills";

import { useBeforeLeave, useLocation, useNavigate } from "@solidjs/router";
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  ErrorBoundary,
  type JSX,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { json, type Row } from "../../shared/data";
import { html } from "../../shared/text";
import { verseEnding } from "../quran/quran-verse-words";
import {
  LanguageColumns,
  type ColumnLanguage,
} from "../hadith/language-columns";
import { publishBookPagination } from "../reader/book-pagination";
import { ReadingActions } from "../reader/reading-actions";
import { load } from "../../shared/data";
import { HadithDetailLink } from "../hadith/hadith-detail-link";
import { BookHeadingRail } from "../reader/book-heading-rail";
import {
  broad,
  quranSources,
  SearchFilters,
  toggleFilter,
  type Filter,
  type Section,
} from "./search-filters";
import "./search-results.css";

const filterKeys = ["b", "tafsir", "book", "corpus", "category"];
const kinds: Record<string, string> = {
  quran: "Quran · Ayah",
  translation: "Quran · Translation",
  tafsir: "Tafsir",
  hadith: "Hadith",
  sharh: "Sharh",
  sirah: "History & Sirah",
  intro: "Introduction",
};
type ResultPage = {
  items: Row[];
  total: number;
  nextOffset: number | null;
  previousOffset: number | null;
};

function isSearchLanguage(fragment: Row) {
  return fragment.lang === "en" || fragment.lang === "ar";
}

function SearchResult(p: {
  row: Row;
  only?: ColumnLanguage;
}) {
  const r = p.row;
  const article = r.corpus === "community";
  const kind = article
    ? (r.isBlog ?? r.url.startsWith("/blog/"))
      ? "Blog · Article"
      : r.postKind === "note" ? "Community · Post" : "Community · Article"
    : r.kind || kinds[r.corpus] || r.corpus;
  const parallelAyahs =
    r.corpus === "translation" &&
    r.ayahs.length &&
    !r.fragments.some((f: Row) => f.lang === "ar");
  const bodies: Row[] = r.fragments.filter((f: Row) => isSearchLanguage(f) && f.html?.trim());
  if (parallelAyahs) bodies.push({ lang: "ar", ayahs: true });
  const fragments = [...bodies];
  for (const [lang, title] of [
    ["en", r.titleEn],
    ["ar", r.titleAr],
  ]) {
    if (title && !fragments.some((f) => f.lang === lang))
      fragments.push({ lang });
  }
  // A translated title may be the only content in its column.
  fragments.sort((a, b) => Number(a.lang === "ar") - Number(b.lang === "ar"));
  const visible = (lang: string) =>
    !p.only || lang === p.only || !bodies.some((f) => f.lang === p.only);
  const sourcePreview = () => {
    const previews: Row[] = (r.sourcePreviews || []).filter(isSearchLanguage);
    if (p.only) return previews.find(preview => preview.lang === p.only);
    return previews.find(preview => preview.matched) || previews[0];
  };
  const ayahs = () => (
    <div class="search-result-ayahs" lang="ar" dir="rtl">
      <For each={r.ayahs}>
        {(v: Row) => (
          <>
            {v.text}{"\u00a0"}{verseEnding({ num: v.ref })}{" "}
          </>
        )}
      </For>
    </div>
  );
  const fullWidthBody = bodies.length === 1 && fragments.length > 1 ? bodies[0] : undefined;
  const body = (f: Row) => <>
    <Show when={f.ayahs}>{ayahs()}</Show>
    <Show when={f.html}>
      <div class="search-result-excerpt" innerHTML={html(f.html)} />
    </Show>
    <Show when={r.context?.[f.lang === "ar" ? "ar" : "en"]}>
      <a class="passage-context" href={r.context.href}>
        § {f.lang === "ar" ? r.context.ar : r.context.en}
      </a>
    </Show>
    <Show when={r.classification || r.grade}>
      <small class="search-result-grading">
        {[
          r.classification?.attribution,
          ...(r.classification?.chainCategories || []),
        ]
          .map((c) => c?.[f.lang === "ar" ? "title" : "title_en"])
          .filter(Boolean)
          .concat(
            r.grade?.[f.lang === "ar" ? "grade" : "grade_en"] || [],
          )
          .join(" · ")}
      </small>
    </Show>
  </>;
  return (
    <article class="search-result" data-result-kind={r.corpus}>
      <header class="search-result-header">
        <span class="ux-pill">{kind}</span>
        <Show when={r.author}>
          <span dir="auto">{r.author}</span>
        </Show>
        <Show when={r.publishedAt}>
          <time datetime={r.publishedAt}>
            {new Date(r.publishedAt).toLocaleDateString("en-US", {
              year: "numeric",
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            })}
          </time>
        </Show>
      </header>
      <Show when={sourcePreview()}>{preview =>
        <div class="search-result-source-preview"
          classList={{"search-result-source-line": !preview().matched}}
          lang={preview().lang} dir={preview().lang === "ar" ? "rtl" : "ltr"}
          innerHTML={html(preview().html)} />
      }</Show>
      <Show when={r.ayahs?.length && !parallelAyahs && p.only !== "en"}>
        {ayahs()}
      </Show>
      <div class="ui-reading-columns search-result-columns" dir="ltr">
        <For each={fragments.filter((f) => visible(f.lang))}>
          {(f: Row) => (
            <section lang={f.lang} dir={f.lang === "en" ? "ltr" : "rtl"}>
              <Show when={!article && r.corpus !== "catalog"}>
                <div class="search-result-reference">
                  <a href={r.url}>
                    <bdi>{f.lang === "ar" ? r.bookAr || r.book : r.book}</bdi>
                    <Show when={!r.sourceReference}>{" "}<bdi>
                      {f.lang === "ar"
                        ? String(r.reference || "").replace(/\d/g, (d) =>
                            String.fromCharCode(1632 + Number(d)),
                          )
                        : r.reference}
                    </bdi></Show>
                  </a>
                  <Show when={r.sourceReference}>{source =>
                    <a href={source().href} class="search-result-source-reference"><bdi>({f.lang === "ar" ? source().ar : source().en})</bdi></a>
                  }</Show>
                  <Show when={r.corpus === "hadith" && f.lang === "en"}>
                    <HadithDetailLink href={r.url} />
                  </Show>
                  <Show
                    when={r.narrator?.[f.lang === "ar" ? "name" : "name_en"]}
                  >
                    {(name) => <span>– {name()}</span>}
                  </Show>
                </div>
              </Show>
              <Show
                when={
                  f.lang === "en" ? r.titleEn : f.lang === "ar" ? r.titleAr : ""
                }
              >
                {(title) => (
                  <h2>
                    <a href={r.url} dir="auto" innerHTML={html(title())} />
                  </h2>
                )}
              </Show>
              <Show when={!fullWidthBody}>{body(f)}</Show>
            </section>
          )}
        </For>
      </div>
      <Show when={fullWidthBody}>{f =>
        <div class="search-result-full-body" lang={f().lang} dir={f().lang === "en" ? "ltr" : "rtl"}>
          {body(f())}
        </div>
      }</Show>
      <Show when={!fragments.length}>
        <a href={r.url}>
          {r.book} {r.reference}
        </a>
      </Show>
      <Show when={r.record}>
        <ReadingActions
          chapter
          book={{
            alias: r.alias,
            type: r.corpus,
            shortName_en: r.book,
            shortName: r.bookAr,
          }}
          item={r.record}
          shareItem={async () =>
            (await load("/pages/" + r.alias + ":" + r.reference)).item
          }
        />
      </Show>
    </article>
  );
}

function ResultStream(p: {
  endpoint: string;
  filters: () => JSX.Element;
  sort: () => JSX.Element;
}) {
  const [only, setOnly] = createSignal<ColumnLanguage>();
  const [first, { refetch }] = createResource(
    () => json(p.endpoint) as Promise<ResultPage>,
  );
  const [pages, setPages] = createSignal<ResultPage[]>([]);
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(false);
  const next = () => (pages().at(-1) || first())?.nextOffset;
  const loc = useLocation();
  function pageHref(offset?: number | null) {
    if (offset == null) return;
    const query = new URLSearchParams(loc.search);
    query.delete("offset");
    query.set("o", String(offset));
    return loc.pathname + "?" + query;
  }
  publishBookPagination(() => ({
    previous: pageHref(first.error ? null : first()?.previousOffset),
    next: pageHref(first.error ? null : first()?.nextOffset),
  }));
  let disposed = false,
    sentinel!: HTMLDivElement;
  onCleanup(() => {
    disposed = true;
  });
  async function more() {
    const offset = next();
    if (offset == null || busy()) return;
    setBusy(true);
    setError(false);
    try {
      const url = new URL(p.endpoint, location.origin);
      url.searchParams.set("offset", String(offset));
      const data = await json(url.pathname + url.search);
      if (!disposed) setPages((prev) => [...prev, data]);
    } catch {
      if (!disposed) setError(true);
    } finally {
      if (!disposed) setBusy(false);
    }
  }
  const entry = loc.pathname + loc.search;
  function savePosition() {
    if (location.pathname + location.search !== entry) return;
    history.replaceState({ ...history.state, searchPosition: {
      entry, y: window.scrollY, pages: pages().length, language: only(),
    } }, "");
  }
  useBeforeLeave(savePosition);
  onMount(() => {
    const saved = history.state?.searchPosition;
    let restoring = saved?.entry === entry;
    if (restoring) setOnly(saved.language);
    window.addEventListener("pagehide", savePosition);
    onCleanup(() => window.removeEventListener("pagehide", savePosition));
    createEffect(() => {
      if (!restoring || !first.latest || busy() || error()) return;
      if (pages().length < saved.pages && next() != null) {
        void more();
        return;
      }
      restoring = false;
      void document.fonts.ready.then(() => requestAnimationFrame(() => {
        if (!disposed) window.scrollTo({ top: saved.y, behavior: "instant" });
      }));
    });
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !restoring && !error()) void more();
      },
      { rootMargin: "180px" },
    );
    observer.observe(sentinel);
    onCleanup(() => observer.disconnect());
  });
  return (
    <>
      <ErrorBoundary
        fallback={(_, reset) => (
          <p role="alert">
            Unable to load search results.{" "}
            <button
              class="ux-text-action"
              onClick={() => {
                void refetch();
                reset();
              }}
            >
              Try again
            </button>
          </p>
        )}
      >
        <Show when={first()}>
          {(data) => (
            <>
              <div class="search-results-summary">
                {p.filters()}
                <div class="search-results-meta">
                  {p.sort()}
                  <p class="search-results-count">
                    {data().total.toLocaleString("en-US")} results found
                  </p>
                </div>
              </div>
              <Show when={pageHref(data().previousOffset)}>
                {(href) => <a href={href()}>Previous results</a>}
              </Show>
              <Show
                when={[
                  ...data().items,
                  ...pages().flatMap((page) => page.items),
                ].some((row) => row.fragments.filter(isSearchLanguage).length > 1 || row.ayahs?.length)}
              >
                <LanguageColumns
                  label="Search result languages"
                  controls="search-result-list"
                  only={only()}
                  onChange={setOnly}
                />
              </Show>
              <section
                aria-label="Search results"
                id="search-result-list"
                class="search-results-list"
              >
                <For each={data().items}>
                  {(row) => (
                    <SearchResult row={row} only={only()} />
                  )}
                </For>
                <For each={pages()}>
                  {(page) => (
                    <For each={page.items}>
                      {(row) => (
                        <SearchResult row={row} only={only()} />
                      )}
                    </For>
                  )}
                </For>
              </section>
              <Show
                when={!data().items.length && next() == null && !pages().length}
              >
                <p>No matching records.</p>
              </Show>
              <Show when={next() != null}>
                <button
                  class="ux-secondary-action"
                  disabled={busy()}
                  onClick={more}
                >
                  {busy()
                    ? "Loading…"
                    : error()
                      ? "Retry loading results"
                      : "Load more results"}
                </button>
              </Show>
            </>
          )}
        </Show>
      </ErrorBoundary>
      <div ref={sentinel} aria-hidden="true" />
    </>
  );
}

function RecentSearches(p: { href: string }) {
  const [recent, setRecent] = createSignal<string[]>([]);
  createEffect(() => {
    const current = p.href;
    try {
      const key = "hadithdb.recentSearches.v1",
        history: string[] = [],
        seen = new Set<string>();
      for (const value of [
        current,
        ...JSON.parse(localStorage.getItem(key) || "[]"),
      ]) {
        const url = new URL(value, location.origin),
          q = url.searchParams.get("q")?.trim().toLowerCase();
        if (
          url.origin !== location.origin ||
          !["/", "/quran"].includes(url.pathname) ||
          !q ||
          seen.has(q)
        )
          continue;
        seen.add(q);
        history.push(url.pathname + url.search);
        if (history.length === 6) break;
      }
      setRecent(history.slice(1));
      localStorage.setItem(key, JSON.stringify(history));
    } catch {
      setRecent([]);
    }
  });
  return (
    <Show when={recent().length}>
      <nav class="search-results-recent" aria-label="Recent searches">
        Recent searches
        <For each={recent()}>
          {(href) => (
            <a class="ux-pill" href={href} dir="auto">
              {new URLSearchParams(href.split("?")[1]).get("q")}
            </a>
          )}
        </For>
      </nav>
    </Show>
  );
}

export function SearchResults() {
  const loc = useLocation(),
    go = useNavigate();
  const params = () => new URLSearchParams(loc.search),
    term = () => params().get("q") || "";
  const quran = () => loc.pathname.startsWith("/quran");
  const [catalog, { refetch }] = createResource(
    () => json("/search/filters") as Promise<Section[]>,
  );
  const sections = () => (catalog.error ? [] : catalog() || []);
  const selected = createMemo(() =>
    filterKeys.flatMap((field) =>
      params()
        .getAll(field)
        .map((value) => ({
          field,
          value,
          label:
            (field === "b" && broad.find((f) => f.value === value)?.label) ||
            sections()
              .filter((s) => s.field === field || field === "book")
              .flatMap((s) => s.options)
              .find((o) => o.value === value)?.label ||
            value,
        })),
    ),
  );
  const [find, setFind] = createSignal(""),
    [open, setOpen] = createSignal(false);
  function withoutOffset() {
    const query = params();
    query.delete("o");
    query.delete("offset");
    return query;
  }
  function apply(filters: Filter[]) {
    const query = withoutOffset();
    for (const key of filterKeys) query.delete(key);
    for (const f of filters) query.append(f.field, f.value);
    go(loc.pathname + "?" + query);
  }
  const canSort = () =>
    quran() ||
    (selected().length > 0 &&
      selected().every(
        (f) =>
          f.field === "tafsir" ||
          (f.field === "b" && quranSources.includes(f.value)),
      ));
  const sortHref = (canonical: boolean) => {
    const query = withoutOffset();
    if (canonical) query.set("sort", "canonical");
    else query.delete("sort");
    return loc.pathname + "?" + query;
  };
  const endpoint = () => {
    const query = params();
    query.set("view", "results");
    if (canSort()) query.set("area", "quran");
    else query.delete("area");
    return "/search?" + query;
  };
  return (
    <main class="search-results-layout ui-sidebar-page ux-system">
      <PageMetadata title={"Search results for " + term()} description={"Search results for “" + term() + (loc.pathname === "/quran" ? "” across the Quran and tafsir." : "” across Hadith, Sharh, History, Tafsir, Quran, Blog, and Community posts and articles.")} robots="noindex,follow" />
      <div class="search-results-main">
        <header class="ux-page-heading search-results-heading">
          <h1 class="ux-page-title">
            Search results for “<bdi>{term()}</bdi>”
          </h1>
          <button
            class="ux-secondary-action"
            aria-haspopup="dialog"
            aria-controls="command-search-dialog"
            onClick={() =>
              window.dispatchEvent(new Event("islamdb-edit-search"))
            }
          >
            Edit search
          </button>
        </header>
        <RecentSearches href={loc.pathname + "?" + withoutOffset()} />
        <Show when={endpoint()} keyed>
          {(key) => (
            <ResultStream
              endpoint={key}
              filters={() => (
                <SelectedFilterPills items={selected()} label={f => f.label}
                  remove={f => apply(selected().filter(x => x !== f))} clear={() => apply([])} />
              )}
              sort={() => (
                <Show when={canSort()}>
                  <nav
                    class="ux-view-selector"
                    aria-label="Sort search results"
                  >
                    <For each={["Relevance", "Quran order"]}>
                      {(label, i) => (
                        <a
                          class="ux-view-option"
                          classList={{
                            active:
                              (params().get("sort") === "canonical") === !!i(),
                          }}
                          aria-current={
                            (params().get("sort") === "canonical") === !!i()
                              ? "page"
                              : undefined
                          }
                          href={sortHref(!!i())}
                        >
                          {label}
                        </a>
                      )}
                    </For>
                  </nav>
                </Show>
              )}
            />
          )}
        </Show>
      </div>
      <BookHeadingRail
        class="search-results-rail"
        asideLabel="Search filters"
        label="Filter books and sources"
        listClass="search-results-filter-list"
        title="Search filters"
        header={
            <button
              class="ux-secondary-action search-results-filter-toggle"
              aria-expanded={open()}
              aria-controls="search-results-filters"
              onClick={() => setOpen(!open())}
            >
              Search filters
            </button>
        }
      >
        <div id="search-results-filters" classList={{ open: open() }}>
          <SearchFilters
            sections={sections()}
            find={find()}
            setFind={setFind}
            has={(field, value) =>
              selected().some((f) => f.field === field && f.value === value)
            }
            quran={quran()}
            error={catalog.error}
            retry={() => refetch()}
            toggle={(option, section) =>
              apply(toggleFilter(selected(), sections(), option, section))
            }
          />
        </div>
      </BookHeadingRail>
    </main>
  );
}
