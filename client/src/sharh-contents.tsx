import { For, Show, createMemo, createResource, createSignal, onCleanup, createEffect } from "solid-js";
import { Title } from "@solidjs/meta";
import { useLocation, useSearchParams } from "@solidjs/router";
import { json, type Row } from "./data";
import { Icon } from "./unlocked-shell";

const label = (book: Row) => book.shortName_en || book.name_en || book.alias;
const number = (row: Row) => (row.level === 1 ? "C" : "S") +
  [row.h1, row.h2, row.h3].slice(0, row.level).map(Number).join(".");
const normalize = (text: string) => text.normalize("NFKD").toLowerCase()
  .replace(/[\p{M}ـʿʾ’']/gu, "").replace(/[أإآٱ]/g, "ا").trim();

export function SharhContents() {
  const loc = useLocation();
  const [params, setParams] = useSearchParams<{book?: string; filter?: string; expanded?: string; collapsed?: string}>();
  const [data] = createResource(
    () => "/reader" + loc.pathname.replace(/\/$/, "") + "/outline" + (params.book ? "?book=" + encodeURIComponent(params.book) : ""),
    path => json(path),
  );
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
  const isOpen = (id: number) => query() ? !overrides().has(String(id)) : overrides().has(String(id));
  function toggle(id: number) {
    const ids = overrides();
    if (!ids.delete(String(id))) ids.add(String(id));
    setParams({ [query() ? "collapsed" : "expanded"]: [...ids].join(",") || undefined }, { replace: true, scroll: false });
  }
  const search = () => <div class="ux-rail-search">
    <Icon name="funnel" />
    <input type="search" aria-label="Search chapters and sections" placeholder="Search chapters" value={params.filter || ""} onInput={e => filter(e.currentTarget.value)} />
    <button type="button" aria-label="Clear chapter search" onClick={() => filter("")}><Icon name="x-lg" /></button>
  </div>;
  let table: HTMLTableElement | undefined, rail: HTMLElement | undefined;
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
      const link = rail?.querySelector<HTMLElement>('[aria-current="location"]');
      if (!rail?.clientHeight || !link) return;
      const bounds = rail.getBoundingClientRect(), item = link.getBoundingClientRect();
      if (item.top < bounds.top) rail.scrollTop += item.top - bounds.top;
      else if (item.bottom > bounds.bottom) rail.scrollTop += item.bottom - bounds.bottom;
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
    <td colSpan={r.title ? 1 : 2}><a href={r.href}>{r.title_en || (r.level === 1 ? "Chapter" : "Section")}</a></td>
    <Show when={r.title}><td lang="ar" dir="rtl"><a href={r.href}>{r.title}</a></td></Show>
  </>;
  return <Show when={data()} fallback={<p role="status">Loading Sharḥ contents…</p>}>{d => <main class="quran-library ux-system row g-0 ux-book-toc container-fluid sharh-contents">
    <Title>{label(d().book)} · Sharḥ contents · IslamDB</Title>
    <section class="shelf-column col-lg">
      <a href="/books?sharh">Sharḥ books</a>
      <h1 class="ux-page-title">{label(d().book)}</h1>
      <p lang="ar" dir="rtl">{d().book.name || d().book.shortName}</p>
      <p>{d().book.authorShortName_en}</p>
      <Show when={d().chapters[0]}>{first => <a class="ux-primary-action" href={first().href}>Read commentary on {label(d().source)}</a>}</Show>
      <Show when={d().coveredBooks.length > 1}>
        <nav class="nav ux-view-selector my-3" aria-label="Referenced hadith book"><For each={d().coveredBooks}>{b =>
          <a class="ux-view-option" aria-current={b.alias === d().source.alias ? "page" : undefined} href={loc.pathname + "?book=" + encodeURIComponent(b.alias)}>{label(b)}</a>
        }</For></nav>
      </Show>
      <h2 class="ux-section-title mt-3">Chapters</h2>
      <div class="d-lg-none mb-2">{search()}</div>
      <Show when={visible().length} fallback={<p role="status">{query() ? "No matching chapters or sections." : "No linked commentary for this source."}</p>}>
        <table class="table ux-toc-table" ref={table} aria-label={d().source && label(d().source) + " chapters"}><tbody>
          <For each={visible()}>{({ chapter, sections }) => <>
            <tr class="chapter" data-chapter={chapter.id}><td>{chapter.start}</td><td class="text-nowrap">
              <Show when={sections.length > 0}><button class="toc-expand-btn" type="button" aria-label={(isOpen(chapter.id) ? "Hide" : "Show") + " sections for " + number(chapter)} aria-expanded={isOpen(chapter.id)} onClick={() => toggle(chapter.id)}>
                <Icon name={isOpen(chapter.id) ? "chevron-down" : "chevron-right"} /></button>{" "}</Show>{number(chapter)}
            </td>{titleCells(chapter)}</tr>
            <Show when={isOpen(chapter.id)}><For each={sections}>{r =>
              <tr class="toc-section-row" classList={{"toc-subsection-row": r.level === 3}}><td>{r.start}</td><td>{number(r)}</td>{titleCells(r)}</tr>
            }</For></Show>
          </>}</For>
        </tbody></table>
      </Show>
    </section>
    <aside class="book-rail col-lg-3 d-none d-lg-block"><h2 class="ux-rail-title">Book contents</h2>{search()}
      <nav ref={rail} aria-label="Book contents" class="ux-menu-list d-block"><For each={visible()}>{({chapter}) =>
        <a href={chapter.href} aria-current={active() === String(chapter.id) ? "location" : undefined}>{number(chapter)} {chapter.title_en || chapter.title}</a>
      }</For></nav>
    </aside>
  </main>}</Show>;
}
