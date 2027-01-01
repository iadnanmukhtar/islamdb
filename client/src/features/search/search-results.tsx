import { leafFirst } from "../reader/breadcrumbs";
import { matchesSearchTerm, normalize, searchTerms } from "../../../../shared/search-query";
import { studyLabel } from "../../../../shared/study-search";
import { visibleSearchParams } from "./search-params";
import { onTranslationSession } from "../account/google-sign-in";
import { readerHref } from "../../shared/reader-link";
import { CanonicalLocation, SourceLocation } from "../hadith/canonical-location";
import { RecentSearches } from "./recent-searches";
import { PageMetadata } from "../../shared/page-metadata";
import { CountPill } from "../../shared/count-pill";
import { SelectedFilterPills } from "../../shared/selected-filter-pills";

import { HttpHeader, HttpStatusCode } from "@solidjs/start";
import { useBeforeLeave, useLocation, useNavigate } from "@solidjs/router";
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  type JSX,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { json, type Row } from "../../shared/data";
import { html } from "../../shared/text";
import { verseScriptEnding } from "../../../../shared/verse-script";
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
  isQuranScope, filterKeys, searchFilters,
  SearchFilters,
  toggleFilter,
  type Filter,
  type Section,
} from "./search-filters";
import "./search-results.css";

const kinds: Record<string, string> = {
  quran: "Quran · Ayah",
  translation: "Quran · Translation",
  tafsir: "Tafsir",
  hadith: "Hadith",
  sharh: "Sharh",
  sirah: "History & Sirah",
  intro: "Introduction",
  toc: "Heading",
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

// Compare the actual wrapped heights after font loading and every resize.
// Only separate the excerpts when alignment would leave two lines of empty space.
function observeTitles(columns: HTMLElement) {
  const titles = [...columns.querySelectorAll("h2")];
  if (!titles.length) return;
  const update = () => {
    const heights = titles.map(title => title.getBoundingClientRect().height);
    const gap = Math.abs(heights[0] - (heights[1] || 0));
    const line = Math.min(...titles.map(title => parseFloat(getComputedStyle(title).lineHeight)));
    columns.classList.toggle("independent-excerpts", gap >= 2 * line - 1);
  };
  const observer = new ResizeObserver(update);
  titles.forEach(title => observer.observe(title));
  update();
  onCleanup(() => observer.disconnect());
}

function SearchResult(p: {
  row: Row;
  terms: string[];
  only?: ColumnLanguage;
}) {
  const r = p.row;
  // Metadata is plain text. Keep it out of the excerpt HTML pipeline.
  const highlight = (value: string) => String(value ?? "").split(/([\p{L}\p{M}\p{N}]+)/gu)
    .map((part, i) => i % 2 && matchesSearchTerm(normalize(part), p.terms) ? <mark>{part}</mark> : part);
  const href = readerHref(r.url);
  const book = { alias: r.alias, type: r.corpus, shortName_en: r.book, shortName: r.bookAr, name_en: r.name_en, name: r.name };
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
  const ending = (ref: string) => (
    <>{"\u00a0"}<span class="quran-ayah-end-marker" dir="rtl">{verseScriptEnding(Number(ref.split(":")[1]))}</span></>
  );
  const label = (lang: string) => {
    if (r.study) return r.study.subtype;
    const bookName = lang === "ar" ? r.bookAr || r.book : r.book;
    if (r.sourceReference) return bookName;
    const ref = r.quranReference?.[lang];
    if (ref) return r.corpus === "quran" ? ref : bookName + " · " + ref;
    const number = lang === "ar"
      ? String(r.reference || "").replace(/\d/g, d => String.fromCharCode(1632 + Number(d)))
      : r.reference;
    return [bookName, number].filter(Boolean).join(" ");
  };
  const ayahs = () => (
    <div class="search-result-ayahs" classList={{"search-result-source-preview": !!r.study || r.corpus === "tafsir"}} lang="ar" dir="rtl">
      <For each={r.ayahs}>
        {(v: Row) => (
          <>
            {v.html ? <span innerHTML={html(v.html)} /> : v.text}{ending(v.ref)}{" "}
          </>
        )}
      </For>
    </div>
  );
  const fullWidthBody = bodies.length === 1 && fragments.length > 1 ? bodies[0] : undefined;
  let columns!: HTMLDivElement;
  createEffect(() => {
    if (bodies.length === 2 && !p.only) observeTitles(columns);
  });
  const body = (f: Row) => <>
    <Show when={f.ayahs}>{ayahs()}</Show>
    <Show when={f.html}>
      <div class="search-result-excerpt">
        <span innerHTML={html(f.html)} />
        <Show when={r.corpus === "quran" && f.lang === "ar" && r.quranReference}>{ending(r.reference)}</Show>
      </div>
    </Show>
    <Show when={r.originalSections?.length || r.context?.[f.lang === "ar" ? "ar" : "en"]}>
      <Show when={r.corpus === "hadith"} fallback={<a class="passage-context" href={readerHref(r.context.href)}
        title={r.context.repeated?.[f.lang] ? r.context[f.lang] : undefined}>
        § {r.context.repeated?.[f.lang] ? (f.lang === "ar" ? "القسم" : "Section") : highlight(r.context[f.lang])}
      </a>}>
        <SourceLocation class="passage-context" book={book} arabic={f.lang === "ar"}
          headings={r.originalSections?.length ? leafFirst<Row>(r.originalSections) : [{href:r.context.href, title:r.context.ar, title_en:r.context.en}]} />
      </Show>
    </Show>
    <CanonicalLocation path={r.canonicalPath} book={book} arabic={f.lang === "ar"} />
    <Show when={r.classification || r.grade}>
      <small class="search-result-grading">
        {highlight([
          r.classification?.attribution,
          ...(r.classification?.chainCategories || []),
        ]
          .map((c) => c?.[f.lang === "ar" ? "title" : "title_en"])
          .filter(Boolean)
          .concat(
            r.grade?.[f.lang === "ar" ? "grade" : "grade_en"] || [],
          )
          .join(" · "))}
      </small>
    </Show>
  </>;
  return (
    <article class="search-result" classList={{"search-result-word": String(r.id).startsWith("dictionary:")}} data-result-kind={r.corpus}>
      <header class="search-result-header">
        <span class="ux-pill">{r.study ? studyLabel(r.study.category) : kind}</span>
        <Show when={r.study}>
          <a href={href}>{highlight(r.quranReference?.en || r.reference)}</a>
        </Show>
        <Show when={!r.study && r.author}>
          <span dir="auto">{highlight(r.author)}</span>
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
      <Show when={r.ayahs?.length && !parallelAyahs && (p.only !== "en" || r.study)}>
        {ayahs()}
      </Show>
      <div ref={columns} class="ui-reading-columns search-result-columns" dir="ltr">
        <For each={fragments.filter((f) => visible(f.lang))}>
          {(f: Row) => (
            <section lang={f.lang} dir={f.lang === "en" ? "ltr" : "rtl"}>
              <Show when={!article && r.corpus !== "catalog"}>
                <div class="search-result-reference">
                  <a href={href}>
                    <bdi>{highlight(label(f.lang))}</bdi>
                  </a>
                  <Show when={r.study && r.author}><span class="text-secondary">{highlight(r.author)}</span></Show>
                  <Show when={r.sourceReference}>{source =>
                    <a href={readerHref(source().href)} class="search-result-source-reference"><bdi>({highlight(f.lang === "ar" ? source().ar : source().en)})</bdi></a>
                  }</Show>
                  <Show when={r.corpus === "hadith" && f.lang === "en"}>
                    <HadithDetailLink href={href} />
                  </Show>
                  <Show
                    when={r.narrator?.[f.lang === "ar" ? "name" : "name_en"]}
                  >
                    {(name) => <span>– {highlight(name())}</span>}
                  </Show>
                </div>
              </Show>
              <div class="search-result-content">
                <Show
                  when={
                    f.lang === "en" ? r.titleEn : f.lang === "ar" ? r.titleAr : ""
                  }
                >
                  {(title) => (
                    <h2>
                      <a href={href} dir="auto" innerHTML={html(title())} />
                    </h2>
                  )}
                </Show>
                <Show when={!fullWidthBody && (f.html || f.ayahs || r.context || r.originalSections?.length || r.canonicalPath?.length || r.classification || r.grade)}>
                  <div class="search-result-body">{body(f)}</div>
                </Show>
              </div>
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
        <a href={href}>
          {label("en")}
        </a>
      </Show>
      <Show when={r.record}>
        <ReadingActions
          chapter
          book={book}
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
  query: string;
  first?: ResultPage;
  filters: () => JSX.Element;
  sort: () => JSX.Element;
}) {
  const terms = createMemo(() => searchTerms(p.query));
  const [only, setOnly] = createSignal<ColumnLanguage>();
  const [pages, setPages] = createSignal<ResultPage[]>([]);
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(false);
  const next = () => (pages().at(-1) || p.first)?.nextOffset;
  const loc = useLocation();
  function pageHref(offset?: number | null) {
    if (offset == null) return;
    const query = visibleSearchParams(loc.search);
    query.delete("offset");
    query.set("o", String(offset));
    return loc.pathname + "?" + query;
  }
  publishBookPagination(() => ({
    previous: pageHref(p.first?.previousOffset),
    next: pageHref(p.first?.nextOffset),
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
      if (!restoring || !p.first || busy() || error()) return;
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
      <Show when={p.first}>
        {(data) => (
          <>
            <div class="search-results-summary" data-reading-controls={data().previousOffset != null || data().nextOffset != null ? "" : undefined}>
              {p.filters()}
              <div class="search-results-meta">
                {p.sort()}
              </div>
            </div>
            <Show when={pageHref(data().previousOffset)}>
              {(href) => <a href={href()}>Previous results</a>}
            </Show>
            <Show
              when={[
                ...data().items,
                ...pages().flatMap((page) => page.items),
              ].some((row) => row.fragments.filter(isSearchLanguage).length > 1 || (row.corpus === "translation" && row.ayahs?.length))}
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
                  <SearchResult row={row} terms={terms()} only={only()} />
                )}
              </For>
              <For each={pages()}>
                {(page) => (
                  <For each={page.items}>
                    {(row) => (
                      <SearchResult row={row} terms={terms()} only={only()} />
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
      <div ref={sentinel} aria-hidden="true" />
    </>
  );
}

export function SearchResults() {
  let layout!: HTMLElement;
  const [mobile, setMobile] = createSignal(false);
  onMount(() => {
    const screen = window.matchMedia("(max-width: 991.98px)");
    const syncMobile = () => setMobile(screen.matches);
    syncMobile();
    screen.addEventListener("change", syncMobile);
    onCleanup(() => screen.removeEventListener("change", syncMobile));
    const header = document.querySelector(".ux-masthead");
    if (!header) return;
    const measure = () => layout.style.setProperty("--search-header-height", header.getBoundingClientRect().height + "px");
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    measure();
    onCleanup(() => observer.disconnect());
  });
  const loc = useLocation(),
    go = useNavigate();
  const params = () => visibleSearchParams(loc.search),
    term = () => params().get("q") || "";
  const [catalog, { refetch }] = createResource(
    () => json("/search/filters") as Promise<Section[]>,
  );
  const sections = () => (catalog.error ? [] : catalog() || []);
  const selected = createMemo(() =>
    searchFilters(params(), loc.pathname).map(({ field, value, label }) => ({
      field,
      value,
      label:
        (field === "b" && broad.find((f) => f.value === value)?.label) ||
        sections()
          .filter((s) => s.field === field || field === "book")
          .flatMap((s) => s.options)
          .find((o) => o.value === value)?.label ||
        label,
    })),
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
    if (!isQuranScope(filters)) query.delete("sort");
    go((filters.length ? loc.pathname : "/") + "?" + query);
  }
  const canSort = () => isQuranScope(selected());
  const sortHref = (canonical: boolean) => {
    const query = withoutOffset();
    if (canonical) query.set("sort", "canonical");
    else query.delete("sort");
    return loc.pathname + "?" + query;
  };
  const resultQuery = () => {
    const query = params();
    if (!filterKeys.some(key => query.has(key))) {
      for (const f of selected()) query.append(f.field, f.value);
    }
    query.set("view", "results");
    if (canSort()) query.set("area", "quran");
    else query.delete("area");
    return query.toString();
  };
  const endpoint = (query: string) => "/search?" + query;
  const [result, { refetch: retrySearch }] = createResource(resultQuery, async query => {
    try { return { query, page: await json(endpoint(query)) as ResultPage }; }
    catch (error) { return { query, status: (error as {status?: number}).status || 503 }; }
  });
  onTranslationSession(() => { void refetch(); void retrySearch(); });
  const current = () => result()?.query === resultQuery() ? result() : undefined;
  const editSearch = () => window.dispatchEvent(new Event("islamdb-edit-search"));
  return (
    <main ref={layout} class="search-results-layout ui-sidebar-page ux-system">
      <PageMetadata browserTitle={[term().trim() && "“" + term().trim() + "”", selected().length === 1 ? selected()[0].label : "Search"]}
        title={"Search results for " + term()} description={"Search results for “" + term() + "” in the library."} robots="noindex,follow" />
      <Show when={!current()?.status} fallback={
        <section class="search-results-outage" aria-labelledby="search-outage-heading">
          <HttpStatusCode code={current()?.status || 503} />
          <HttpHeader name="Cache-Control" value="private, no-store" />
          <h1 id="search-outage-heading" class="ux-page-title">Search is temporarily unavailable</h1>
          <p>We couldn’t load results for “<bdi>{term()}</bdi>”. Please try again in a moment.</p>
          <div class="search-outage-actions">
            <button class="ux-secondary-action" disabled={result.loading} onClick={() => void retrySearch()}>
              {result.loading ? "Trying again…" : "Try again"}
            </button>
            <button class="ux-text-action" aria-haspopup="dialog" aria-controls="command-search-dialog" onClick={editSearch}>Edit search</button>
          </div>
        </section>
      }>
      <div class="search-results-main">
        <header class="ux-page-heading search-results-heading">
          <h1 class="ux-page-title">
            Search results for “<bdi>{term()}</bdi>”
          </h1>
          <button
            class="ux-secondary-action"
            aria-haspopup="dialog"
            aria-controls="command-search-dialog"
            onClick={editSearch}
          >
            Edit search
          </button>
        </header>
        <RecentSearches current={loc.pathname + "?" + withoutOffset()} />
        <Show when={endpoint(resultQuery())} keyed>
          {(key) => (
            <ResultStream
              endpoint={key}
              query={term()}
              first={current()?.page}
              filters={() => (
                <SelectedFilterPills items={selected()} label={f => f.label}
                  remove={f => apply(selected().filter(x => x !== f))} clear={() => apply([])} />
              )}
              sort={() => (
                <Show when={canSort()}>
                  <nav
                    class="ux-view-selector ux-view-selector-tabs"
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
              <i class="bi bi-funnel" aria-hidden="true" />
              Search filters
              <Show when={selected().length}>
                <CountPill>{selected().length}</CountPill>
              </Show>
              <i class="bi bi-chevron-down" aria-hidden="true" />
            </button>
        }
      >
        <div id="search-results-filters" classList={{ open: open() }}>
          <SearchFilters
            activeFirst={mobile()}
            sections={sections()}
            find={find()}
            setFind={setFind}
            has={(field, value) =>
              selected().some((f) => f.field === field && f.value === value)
            }
            error={catalog.error}
            retry={() => refetch()}
            toggle={(option, section) =>
              apply(toggleFilter(selected(), sections(), option, section))
            }
          />
        </div>
      </BookHeadingRail>
      </Show>
    </main>
  );
}
