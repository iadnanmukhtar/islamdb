import { useSearchParams } from "@solidjs/router";
import { publishBookPagination } from "./book-pagination";
import { pageTurnDirection } from "./page-turn-key";
import { createEffect, createMemo, createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { Title } from "@solidjs/meta";
import { DialogHeading } from "../../shared/dialog-heading";
import { Icon } from "../../shared/icon";
import { openPublication } from "./epub-publication";
import { measureBook, type Position } from "./epub-layout";
import "../quran/quran-surah-heading.css";
import "./epub-reader.css";
import "./epub-layout.css";

type Mark = {id:string; label:string; leaf?:number};

function sameMark(a:Mark, b:Mark) {
  return a.id === b.id && (a.leaf || 0) === (b.leaf || 0);
}

function fitSpread(element: HTMLElement, reflow: () => void) {
  const measure = () => {
    const dock = document.querySelector(".reading-dock");
    const bottom = dock?.getBoundingClientRect().top ?? innerHeight;
    const top = element.getBoundingClientRect().top + scrollY;
    element.style.setProperty("--epub-page-height", Math.max(160, bottom - top - 22) + "px");
  };
  onMount(() => {
    measure();
    const observer = new ResizeObserver(() => { measure(); reflow(); });
    for (const node of [element, element.previousElementSibling, document.querySelector(".reading-dock"), document.querySelector(".ux-masthead")])
      if (node) observer.observe(node);
    window.addEventListener("resize", measure);
    document.fonts.addEventListener("loadingdone", reflow);
    onCleanup(() => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      document.fonts.removeEventListener("loadingdone", reflow);
    });
  });
}

export function EpubReader(p: {alias:string}) {
  const [mounted, setMounted] = createSignal(false);
  const [columns, setColumns] = createSignal(2);
  const [params, setParams] = useSearchParams();
  const [marks, setMarks] = createSignal<Mark[]>([]);
  const [storageError, setStorageError] = createSignal("");
  const [panel, setPanel] = createSignal<"Contents"|"Bookmarks">("Contents");
  const abort = new AbortController();
  const key = "islamdb.epub.bookmarks." + p.alias;
  let drawer!: HTMLDialogElement;
  onMount(() => {
    const mq = matchMedia("(min-width: 760px)");
    const resize = () => setColumns(mq.matches ? 2 : 1);
    resize();
    mq.addEventListener("change", resize);
    onCleanup(() => mq.removeEventListener("change", resize));
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(saved)) setMarks(saved.filter(m => m && typeof m.id === "string" && typeof m.label === "string"));
    } catch { /* A disabled store still allows reading. */ }
    setMounted(true);
  });
  onCleanup(() => abort.abort());
  const [book, {refetch}] = createResource(mounted, () => openPublication(p.alias, abort.signal));
  const total = () => book.error ? 0 : (book()?.pages.length || 0);
  const offset = () => Math.max(0, Math.min(total()-1, Math.trunc(Number(params.page)) - 1 || 0));
  // Retrying a damaged chapter needs a fresh archive, even at the same index.
  const sectionIndex = createMemo(() => book.loading || book.error ? undefined : book()?.pages[offset()]?.section);
  const [section] = createResource(sectionIndex, index => book()!.section(index));
  const [layout, setLayout] = createSignal<ReturnType<typeof measureBook>>();
  const [revision, reflow] = createSignal(0, {equals:false});
  let spread!: HTMLDivElement;
  function mountSpread(element: HTMLDivElement) {
    spread = element;
    fitSpread(element, () => reflow(0));
  }
  const tracks = createMemo(() => {
    const flows = section.error ? undefined : section()?.flows;
    return columns() === 1 ? [flows?.join("")] : [flows?.[0], flows?.[1]];
  });
  createEffect(() => {
    revision();
    const current = section.error ? undefined : section();
    const count = columns();
    if (!current || section.loading) return;
    // Wait until Solid has placed all tracks and the dock has sized the spread.
    const frame = requestAnimationFrame(() => {
      if (spread?.isConnected) setLayout(measureBook(spread, current, count));
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  const view = createMemo(() => {
    const measured = layout();
    if (!measured || section.error || section.loading || measured.section !== section()) return;
    const leaf = params.leaf === "last" ? "last" : Math.trunc(Number(params.leaf)) || 0;
    return measured.view({index:offset(),leaf});
  });
  createEffect(() => {
    const visible = view();
    if (visible) layout()!.focusVisibleLinks(visible.current);
  });
  const target = (direction:number) => direction < 0 ? view()?.previous : view()?.next;
  function destination(pos?: Position) {
    if (!pos || pos.index >= total()) return;
    const query = new URLSearchParams();
    if (pos.index) query.set("page", String(pos.index + 1));
    if (pos.leaf) query.set("leaf",String(pos.leaf));
    return "/epub/" + encodeURIComponent(p.alias) + (query.size ? "?" + query : "");
  }
  function go(index: number, leaf?: Position["leaf"]) {
    if (index >= total() && index) return;
    setParams({page:index ? String(index + 1) : undefined, leaf:leaf ? String(leaf) : undefined}, {scroll:false});
    if (drawer?.open) drawer.close();
  }
  publishBookPagination(() => ({
    previous: destination(target(-1)), next: destination(target(1)),
    previousTitle: "Previous spread", nextTitle: "Next spread",
    navigate: url => {
      const query = new URL(url, location.origin).searchParams;
      const leaf = query.get("leaf");
      go(Number(query.get("page") || 1) - 1, leaf === "last" ? leaf : Number(leaf));
    },
  }));
  onMount(() => {
    function turn(event: KeyboardEvent) {
      const direction = pageTurnDirection(event);
      if (!direction) return;
      const pos = target(direction);
      if (!pos || pos.index >= total()) return;
      event.preventDefault();
      go(pos.index, pos.leaf);
    }
    // A note and its backlink can be on different physical leaves.
    function reveal(element: Element | null) {
      const measured = layout(), current = view();
      if (!measured || !current || !element?.closest(".epub-flow")) return;
      const col = measured.columnOf(element);
      if (col >= current.current && col < current.current + measured.width) return;
      const pos = measured.position(col);
      go(pos.index, pos.leaf);
    }
    const fragment = () => reveal(document.getElementById(location.hash.slice(1)));
    const focused = (event: FocusEvent) => reveal(event.target instanceof Element ? event.target : null);
    window.addEventListener("keydown", turn);
    window.addEventListener("hashchange", fragment);
    document.addEventListener("focusin", focused);
    onCleanup(() => {
      window.removeEventListener("keydown", turn);
      window.removeEventListener("hashchange", fragment);
      document.removeEventListener("focusin", focused);
    });
  });
  function bookmark(mark: Mark) {
    const next = marks().some(m => sameMark(m,mark)) ? marks().filter(m => !sameMark(m,mark)) : [...marks(), mark];
    setMarks(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setStorageError(""); }
    catch { setStorageError("Bookmarks are available for this visit. Browser storage is unavailable."); }
  }
  function showPanel(kind: "Contents"|"Bookmarks") {
    setPanel(kind);
    drawer.showModal();
  }
  return <main class="epub-reader" data-type={!book.error ? book()?.type : undefined}>
    <Title>{book.error ? "EPUB reader" : (book()?.title || "EPUB reader")}</Title>
    <Show when={!book.error && !section.error} fallback={<p role="alert">Unable to open this EPUB. <button onClick={() => void refetch()}>Retry</button></p>}>
      <Show when={book()} fallback={<p role="status">Opening EPUB…</p>}>{publication => <>
        <header class="epub-toolbar">
          <button onClick={() => showPanel("Contents")}><Icon name="list"/><span>Contents</span></button>
          <h1>{publication().title}</h1>
          <button onClick={() => showPanel("Bookmarks")}><Icon name="bookmark"/><span>Bookmarks</span></button>
        </header>
        <div ref={mountSpread} class="epub-spread" aria-label="Book pages" aria-busy={!view()}
          style={{"--epub-turn":view()?.translate}}>
          <For each={columns() === 2 ? [0,1] : [0]}>{side => {
            const leaf = () => view()?.leaves[side];
            const current = () => leaf()?.entry;
            const mark = createMemo(() => {
              const visible = leaf();
              if (!visible) return;
              const {id, label} = visible.entry;
              return {id, label, leaf:Number(visible.position.leaf) || 0};
            });
            return <section class="epub-sheet" data-blank={leaf() ? undefined : ""}
              aria-label={current()?.label} tabindex={leaf() ? 0 : -1}>
              <div class="epub-sheet-tools">
                <small title={current()?.chapter}>{side === 0 && columns() === 2 ? publication().title : current()?.chapter}</small>
                <Show when={mark()}>{item => {
                  const saved = () => marks().some(m => sameMark(m,item()));
                  return <button aria-label={"Bookmark " + item().label} aria-pressed={saved()}
                    onClick={() => bookmark(item())}>
                    <Icon name={saved() ? "bookmark-fill" : "bookmark"}/>
                  </button>;
                }}</Show>
              </div>
              <div class="epub-text">
                <Show when={tracks()[side]}>{html =>
                  <div class="epub-viewport" data-wide={columns() === 2 && !tracks()[1] ? "" : undefined}
                    data-sequential={columns() === 1 && section()?.flows.length === 2 ? "" : undefined}>
                    <div class="epub-flow" dir={section()?.rtl ? "rtl" : "ltr"} innerHTML={html()}/>
                  </div>
                }</Show>
              </div>
              <div class="epub-folio"><a href={current()?.href} title={current()?.label}>{current()?.folio}</a></div>
            </section>;
          }}</For>
        </div>
        <dialog ref={drawer} class="epub-drawer" aria-labelledby="epub-drawer-title"
          onClick={e => {if (e.target === drawer && e.clientX > drawer.getBoundingClientRect().right) drawer.close();}}>
          <DialogHeading titleId="epub-drawer-title" closeLabel="Close drawer" onClose={() => drawer.close()}>{panel()}</DialogHeading>
          <Show when={panel() === "Contents"} fallback={
            <Show when={marks().length} fallback={<p>Use the bookmark icon on a passage to save it here.</p>}>
              <For each={marks()}>{mark => {
                const index = publication().pages.findIndex(page => page.id === mark.id);
                return <div class="epub-mark"><button disabled={index < 0} onClick={() => go(index, mark.leaf)}>{mark.label}{mark.leaf ? " · " + (mark.leaf + 1) : ""}</button>
                  <button aria-label={"Remove bookmark for " + mark.label} onClick={() => bookmark(mark)}><Icon name="trash"/></button></div>;
              }}</For>
            </Show>}>
            <For each={publication().chapters}>{chapter => <button class="epub-chapter" onClick={() => go(chapter.index)}>{chapter.title}</button>}</For>
          </Show>
        </dialog>
        <Show when={storageError()}><p role="status">{storageError()}</p></Show>
      </>}</Show>
    </Show>
  </main>;
}
