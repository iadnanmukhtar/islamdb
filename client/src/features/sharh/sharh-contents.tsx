import { searchBookContext } from "../search/search-book-context";
import { headingNumber } from "../reader/book-heading-number";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { For, Show, createMemo, createResource, createSignal, onCleanup, createEffect } from "solid-js";
import { Title } from "@solidjs/meta";
import { useLocation, useSearchParams } from "@solidjs/router";
import { json, type Row } from "../../shared/data";
import { BookDetails } from "../hadith/book-details";
import { BookCollectionNav } from "../library/book-collection-nav";
import { BookContentsSearch } from "../reader/book-contents-search";
import { publishBookPagination } from "../reader/book-pagination";

import { BookOutlineRow, outlineCode as number } from "../reader/book-outline-row";

const label = (book: Row) => book.shortName_en || book.name_en || book.alias;
const normalize = (text: string) => text.normalize("NFKD").toLowerCase()
  .replace(/[\p{M}ـʿʾ’']/gu, "").replace(/[أإآٱ]/g, "ا").trim();

export function SharhContents() {
  const loc = useLocation();
  const [params, setParams] = useSearchParams<{book?: string; filter?: string; expanded?: string; collapsed?: string}>();
  const [data] = createResource(
    () => "/reader" + loc.pathname.replace(/\/$/, "") + "/outline" + (params.book ? "?book=" + encodeURIComponent(params.book) : ""),
    path => json(path),
  );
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
    if (!visible().length) return;
    let frame = 0;
    function update() {
      frame = 0;
      const rows = table?.querySelectorAll<HTMLElement>("[data-chapter]");
      if (!rows?.length) return;
      let current = rows[0];
      for (const row of rows) {
        if (row.getBoundingClientRect().top > window.innerHeight * .28) break;
        current = row;
      }
      const id = current.dataset.chapter!;
      if (active() === id) return;
      setActive(id);

    }
    function schedule() { if (!frame) frame = requestAnimationFrame(update); }
    schedule();
    window.addEventListener("scroll", schedule, {passive: true});
    window.addEventListener("resize", schedule);
    onCleanup(() => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    });
  });
  const titleCells = (r: Row) => <>
    <td class="toc-outline-cell" lang="en" colSpan={r.title ? 1 : 2}><a href={r.href}>{r.title_en || (r.level === 1 ? "Chapter" : "Section")}</a></td>
    <Show when={r.title}><td lang="ar" dir="rtl"><a href={r.href}>{r.title}</a></td></Show>
  </>;
  return <><BookCollectionNav collection="sharh" /><Show when={data()} fallback={<p role="status">Loading Sharḥ contents…</p>}>{d => <main {...searchBookContext(d().book, "b")} class="passage-layout row g-0 hadith-contents-layout ux-system ux-book-toc sharh-contents">
    <Title>{label(d().book)} · Sharḥ contents · IslamDB</Title>
    <section class="col-lg">
      <header class="ux-page-heading ux-book-heading">
      <h1 class="ux-page-title">{label(d().book)}</h1>
      <p class="toc-arabic-title" lang="ar" dir="rtl">{d().book.shortName || d().book.name}</p>
      </header>
      <BookContentsSearch mobile label="Search chapters and sections" value={params.filter || ""} onChange={filter} />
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
      <Show when={visible().length} fallback={<p role="status">{query() ? "No matching chapters or sections." : d().source ? "No linked commentary passages for this book." : "No linked books yet."}</p>}>
        <table id="toc" class="hadith-contents-table ux-toc-table sharh-toc-table" ref={table} aria-label={d().source && label(d().source) + " chapters"}><colgroup><col class="toc-start-column"/><col class="toc-number-column"/><col/><col/></colgroup><tbody>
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
      header={<><h2 class="ux-rail-title">Book contents</h2><BookContentsSearch label="Search chapters and sections" value={params.filter || ""} onChange={filter} /></>}>
      <For each={visible()}>{({chapter}) =>
        <a href={chapter.href} aria-current={active() === String(chapter.id) ? "location" : undefined}>{headingNumber(chapter)} {chapter.title_en || chapter.title}</a>
      }</For>
    </BookHeadingRail>
  </main>}</Show></>;
}
