import { NotFound } from "../../shared/not-found";
import { trackVisibleHeading } from "../../shared/track-visible-heading";
import { readerResource } from "../admin/reader-refresh";
import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { bookEntity } from "../../shared/structured-data";
import { HttpStatusCode } from "@solidjs/start";
import { Meta, Title } from "@solidjs/meta";
import { PageMetadata } from "../../shared/page-metadata";
import { PagePending } from "../../shared/page-pending";
import { BookPage } from "../reader/book-page";
import { BookContentsHeading } from "../reader/book-contents-heading";
import { searchBookContext } from "../search/search-book-context";
import { formatHeadingNumber, headingNumber } from "../reader/book-heading-number";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { For, Show, createMemo, createSignal, onCleanup, createEffect } from "solid-js";

import { useLocation, useSearchParams } from "@solidjs/router";
import { json, type Row } from "../../shared/data";
import { BookDetails } from "../hadith/book-details";
import { BookCollectionNav } from "../library/book-collection-nav";
import { FilterSearch } from "../../shared/filter-search";
import { publishBookPagination } from "../reader/book-pagination";

import { BookOutlineRow, outlineCode as number } from "../reader/book-outline-row";

const label = (book: Row) => book.shortName_en || book.name_en || book.alias;
const normalize = (text: string) => text.normalize("NFKD").toLowerCase()
  .replace(/[\p{M}ـʿʾ’']/gu, "").replace(/[أإآٱ]/g, "ا").trim();

export function SharhContents() {
  const loc = useLocation();
  const [params, setParams] = useSearchParams<{book?: string; filter?: string; expanded?: string; collapsed?: string}>();
  const [result, { refetch }] = readerResource(
    () => "/reader" + loc.pathname.replace(/\/$/, "") + "/outline" + (params.book ? "?book=" + encodeURIComponent(params.book) : ""),
    async path => {
      try { return { data: await json(path) as Row }; }
      catch (error) { return { status: (error as {status?: number}).status || 503 }; }
    },
  );
  const data = () => result()?.data;
  const [details, setDetails] = createSignal(false);
  const targetChapter = createMemo(() => (data()?.chapters || []).find((c: Row) => c.sections.some((s: Row) => loc.hash === "#toc-section-" + s.id)));
  createEffect(() => {
    if (!data() || !/^#toc-(chapter|section)-\d+$/.test(loc.hash)) return;
    const id = loc.hash.slice(1);
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({block:"center"}));
    onCleanup(() => cancelAnimationFrame(frame));
  });
  const query = () => normalize(params.filter || "");
  const matches = (row: Row) => normalize([number(row), row.title_en, row.title, row.start].join(" ")).includes(query());
  const introHref = () => loc.pathname.replace(/\/$/, "") + "/introduction";
  const introLabel = () => data()?.introductions?.length === 1 ? "Introduction (1 article)" : `Introduction (${data()?.introductions?.length} articles)`;
  const articles = createMemo<Row[]>(() => {
    const all: Row[] = data()?.introductions || [];
    const showAll = normalize(introLabel() + " المقدمة").includes(query());
    return all.filter(r => showAll || normalize([r.title_en, r.title].join(" ")).includes(query()))
      .map(r => ({ ...r, level: 2, href: introHref() + "#article-" + formatHeadingNumber(r.h2) }));
  });
  const visible = createMemo(() => (data()?.chapters || []).flatMap((chapter: Row) => {
    const sections: Row[] = matches(chapter) ? chapter.sections : chapter.sections.filter(matches);
    return sections.length || matches(chapter) ? [{ chapter, sections }] : [];
  }) as { chapter: Row; sections: Row[] }[]);
  function filter(value: string) {
    setParams({ filter: value || undefined, collapsed: undefined }, { replace: true, scroll: false });
  }
  const overrides = () => new Set((query() ? params.collapsed : params.expanded)?.split(",").filter(Boolean));
  const isOpen = (id: number) => query() ? !overrides().has(String(id)) : (overrides().has(String(id)) || (params.expanded == null && targetChapter()?.id === id));
  function toggle(id: number) {
    const ids = overrides();
    if (!query() && params.expanded == null && targetChapter()) ids.add(String(targetChapter().id));
    if (!ids.delete(String(id))) ids.add(String(id));
    setParams({ [query() ? "collapsed" : "expanded"]: [...ids].join(",") || (targetChapter() && !query() ? "none" : undefined) }, { replace: true, scroll: false });
  }
  publishBookPagination(() => ({
    previous: data()?.previous?.href, previousTitle: data()?.previous?.label,
    next: data()?.next?.href, nextTitle: data()?.next?.label,
  }));
  let table: HTMLTableElement | undefined;
  const [active, setActive] = createSignal("");
  createEffect(() => {
    if (!visible().length && !articles().length) return;
    onCleanup(trackVisibleHeading(
      () => table?.querySelectorAll<HTMLElement>("[data-chapter]"),
      row => setActive(row.dataset.chapter!),
      () => window.innerHeight * .28,
    ));
  });
  const titleCells = (r: Row) => <>
    <td class="toc-outline-cell" lang="en" colSpan={r.title ? 1 : 2}><InlineText kind="heading" id={r.id} field="title_en"><a href={r.href}>{r.title_en || (r.level === 1 ? "Chapter" : "Section")}</a></InlineText> <ContentEditor kind="heading" id={r.id}/></td>
    <Show when={r.title}><td lang="ar" dir="rtl"><InlineText kind="heading" id={r.id} field="title"><a href={r.href}>{r.title}</a></InlineText></td></Show>
  </>;
  return <><BookCollectionNav collection="sharh" /><Show when={data()} fallback={<Show when={result()?.status} fallback={<PagePending />}>{status => status() === 404 ? <NotFound/> : <section>
      <HttpStatusCode code={status()} /><Meta name="robots" content="noindex,follow" />
      <Title>Unable to load Sharḥ</Title>
      <p role="alert">Unable to load Sharḥ contents.</p>
      <button onClick={() => refetch()}>Retry</button>
    </section>}</Show>}>{d => <BookPage layout="contents" {...searchBookContext(d().book, "b")} class="sharh-contents">
    <PageMetadata entity={bookEntity(d().book, "/sharh/" + encodeURIComponent(d().book.alias))} title={label(d().book)} description={"Browse " + label(d().book) + " by chapter and section" + (d().source ? " of " + label(d().source) : "") + " and open its explanations."}
      path={"/sharh/" + encodeURIComponent(d().book.alias) + (params.book && d().source ? "?book=" + encodeURIComponent(d().source.alias) : "")} />
    <section class="col-lg">
      <BookContentsHeading book={d().book} title={label(d().book)} arabic={d().book.shortName || d().book.name} />
      <FilterSearch mobile label="Search chapters and sections" placeholder="Search chapters" value={params.filter || ""} onChange={filter} />
      <Show when={d().book} keyed>{book =>
        <BookDetails book={book} expanded={details()} onExpandedChange={setDetails}
          start={d().chapters[0]?.href} startLabel={d().source && "Read commentary on " + label(d().source)} />
      }</Show>
      <Show when={d().coveredBooks.length > 1}>
        <nav class="nav ux-view-selector mb-3" aria-label="Referenced hadith book"><For each={d().coveredBooks}>{b =>
          <a class="ux-view-option" aria-current={b.alias === d().source.alias ? "page" : undefined} href={loc.pathname + "?book=" + encodeURIComponent(b.alias)}>{label(b)}</a>
        }</For></nav>
      </Show>
      <h2 class="ux-section-title">Chapters</h2>
      <Show when={visible().length || articles().length} fallback={<p role="status">{query() ? "No matching chapters or sections." : d().source ? "No linked commentary passages for this book." : "No linked books yet."}</p>}>
        <table id="toc" class="hadith-contents-table ux-toc-table sharh-toc-table" ref={table} aria-label={d().source && label(d().source) + " chapters"}><colgroup><col class="toc-start-column"/><col class="toc-number-column"/><col/><col/></colgroup><tbody>
          <Show when={articles().length}>
            <BookOutlineRow heading={{level: 1}} chapterId={0} code="Ci" disclosureLabel="Introduction" open={isOpen(0)} toggle={() => toggle(0)}>
              <td class="toc-outline-cell" lang="en"><a href={introHref()}>{introLabel()}</a></td>
              <td lang="ar" dir="rtl"><a href={introHref()}>المقدمة</a></td>
            </BookOutlineRow>
            <Show when={isOpen(0)}><For each={articles()}>{r =>
              <BookOutlineRow heading={r} code={formatHeadingNumber(r.h2)}>{titleCells(r)}</BookOutlineRow>
            }</For></Show>
          </Show>
          <For each={visible()}>{({ chapter, sections }) => <>
            <BookOutlineRow heading={chapter} chapterId={chapter.id} id={"toc-chapter-" + chapter.id}
              disclosureLabel={sections.length ? number(chapter) : undefined} open={isOpen(chapter.id)} toggle={() => toggle(chapter.id)}>
              {titleCells(chapter)}
            </BookOutlineRow>
            <Show when={isOpen(chapter.id)}><For each={sections}>{r =>
              <BookOutlineRow heading={r} id={"toc-section-" + r.id}>{titleCells(r)}</BookOutlineRow>
            }</For></Show>
          </>}</For>
        </tbody></table>
      </Show>
    </section>
    <BookHeadingRail class="col-lg-3" contents label="Book contents"
      title="Book contents" header={<FilterSearch label="Search chapters and sections" placeholder="Search chapters" value={params.filter || ""} onChange={filter} />}>
      <Show when={articles().length}>
        <a href={introHref()} aria-current={active() === "0" ? "location" : undefined}>{introLabel()}</a>
      </Show>
      <For each={visible()}>{({chapter}) =>
        <a href={chapter.href} aria-current={active() === String(chapter.id) ? "location" : undefined}>{headingNumber(chapter)} {chapter.title_en || chapter.title}</a>
      }</For>
    </BookHeadingRail>
  </BookPage>}</Show></>;
}
