import { BrowserTitle } from "../../shared/browser-title";
import { useSearchParams } from "@solidjs/router";
import { publishBookPagination } from "./book-pagination";
import { createTextSize } from "./text-size";
import { createPageTurn } from "./page-turn";
import { attachPageTurnGestures } from "./page-turn-gestures";
import { pageTurnDirection } from "./page-turn-key";
import { enterReaderFullscreen } from "./reader-fullscreen";
import { createEffect, createMemo, createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { bookPath } from "../../../../shared/book-path";
import { DialogHeading } from "../../shared/dialog-heading";
import { Icon } from "../../shared/icon";
import { readerHref } from "../../shared/reader-link";
import { openPublication, type EpubHeading } from "./epub-publication";
import { EpubScroll, type ScrollPosition } from "./epub-scroll";
import { EpubContents } from "./epub-contents";
import { measureBook, type Position } from "./epub-layout";
import "../quran/quran-surah-heading.css";
import "./epub-reader.css";
import "./epub-layout.css";

type Mark = {id:string; label:string; leaf?:number; progress?:number};

function sameMark(a:Mark, b:Mark) {
  return a.id === b.id && (a.progress || 0) === (b.progress || 0) && (a.leaf || 0) === (b.leaf || 0);
}

function fitSpread(element: HTMLElement, reflow: () => void) {
  const measure = () => {
    if (element.closest("[data-fullscreen]")) return;
    const dock = document.querySelector(".reading-dock");
    const bottom = dock?.getBoundingClientRect().top ?? innerHeight;
    const top = element.getBoundingClientRect().top + scrollY;
    element.style.setProperty("--epub-page-height", Math.max(160, bottom - top - 22) + "px");
  };
  onMount(() => {
    measure();
    // Changing the site chrome can resize the toolbar and the spread in the
    // same frame. Don't resize the observed spread inside its own callback.
    let frame: number;
    const observer = new ResizeObserver(entries => {
      if (entries.some(entry => entry.target !== element)) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(measure);
      }
      reflow();
    });
    for (const node of [element, element.previousElementSibling, document.querySelector(".reading-dock"), document.querySelector(".ux-masthead")])
      if (node) observer.observe(node);
    window.addEventListener("resize", measure);
    document.fonts.addEventListener("loadingdone", reflow);
    onCleanup(() => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      document.fonts.removeEventListener("loadingdone", reflow);
    });
  });
}

export function EpubReader(p: {alias:string}) {
  const [mounted, setMounted] = createSignal(false);
  const [fullscreen, setFullscreen] = createSignal(false);
  const fullscreenLabel = () => fullscreen() ? "Exit full screen" : "Enter full screen";
  let releaseFullscreen: (() => void) | undefined;
  let fullscreenButton!: HTMLButtonElement;
  const [columns, setColumns] = createSignal(2);
  const textSize = createTextSize({
    label: "Book text size", key: "islamdb.epub.text-size", min: 70, max: 150, step: 5, default: 100,
  });
  const [params, setParams] = useSearchParams();
  const [marks, setMarks] = createSignal<Mark[]>([]);
  const [storageError, setStorageError] = createSignal("");
  const [panel, setPanel] = createSignal<"Contents"|"Bookmarks">();
  let selectedHeading: EpubHeading | undefined;
  const abort = new AbortController();
  const key = "islamdb.epub.bookmarks." + p.alias;
  let drawer!: HTMLDialogElement;
  onMount(() => {
    const mq = matchMedia("(min-width: 760px)");
    const resize = () => { setColumns(mq.matches ? 2 : 1); resetScroll(); };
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
  const mobile = () => columns() === 1;
  const [visibleRow,setVisibleRow] = createSignal<ScrollPosition>();
  const [start,setStart] = createSignal<number>();
  const [jump,setJump] = createSignal<{index?:number; leaf?:number; progress?:number}>({});
  function resetScroll(index?:number, leaf?:number, progress?:number) {
    setStart(index == null ? undefined : book()?.pages[index]?.section);
    setVisibleRow(undefined);
    setJump({index,leaf,progress});
  }
  function trackScroll(position:ScrollPosition) {
    setStart(sectionIndex());
    setVisibleRow(position);
    if (position.heading !== offset() || params.leaf)
      setParams({page:position.heading ? String(position.heading+1) : undefined, leaf:undefined}, {scroll:false,replace:true});
  }
  // Retrying a damaged chapter needs a fresh archive, even at the same index.
  const sectionIndex = createMemo(() => book.loading || book.error ? undefined : (mobile() ? start() : undefined) ?? book()?.pages[offset()]?.section);
  const [section] = createResource(sectionIndex, index => book()!.section(index));
  const [layout, setLayout] = createSignal<ReturnType<typeof measureBook>>();
  const [revision, reflow] = createSignal(0, {equals:false});
  const motion = createPageTurn(copy => {
    const visible = view();
    if (visible) layout()!.prepareTurn(copy, visible.current);
  });
  let spread!: HTMLDivElement;
  let sizeAnchor: Range | undefined;
  function mountSpread(element: HTMLDivElement) {
    spread = element;
    fitSpread(element, () => { motion.cancel(); reflow(0); });
    createEffect(() => { if (!mobile()) onCleanup(attachPageTurnGestures(element, turn, () => !!section()?.rtl)); });
    onCleanup(motion.cancel);
    // On a failed chapter the retry screen replaces the spread and toolbar.
    onCleanup(releaseScreen);
  }
  const tracks = createMemo(() => {
    const flows = section.error ? undefined : section()?.flows;
    return [flows?.[0], flows?.[1]];
  });
  createEffect(() => {
    revision();
    textSize.value();
    const current = section.error ? undefined : section();
    const count = columns();
    if (mobile() || !current || section.loading) return;
    // Wait until Solid has placed all tracks and the dock has sized the spread.
    const frame = requestAnimationFrame(() => {
      if (!spread?.isConnected) return;
      const measured = measureBook(spread, current, count, book()!.indices);
      if (sizeAnchor?.startContainer instanceof Text && spread.contains(sizeAnchor.startContainer)) {
        const {leaf} = measured.position(measured.columnOf(sizeAnchor));
        if (leaf !== (Number(params.leaf) || 0))
          setParams({leaf:leaf ? String(leaf) : undefined}, {scroll:false,replace:true});
      } else sizeAnchor = undefined;
      setLayout(measured);
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  const view = createMemo(() => {
    const measured = layout();
    if (mobile() || !measured || section.error || section.loading || measured.section !== section()) return;
    const leaf = params.leaf === "last" ? "last" : Math.trunc(Number(params.leaf)) || 0;
    return measured.view({index:offset(),leaf});
  });
  createEffect(() => {
    const visible = view();
    if (visible) {
      layout()!.focusVisibleLinks(visible.current);
      motion.finish(spread);
    }
  });
  const target = (direction:number) => direction < 0 ? view()?.previous : view()?.next;
  function turn(direction: number) {
    const pos = target(direction);
    if (!pos || pos.index >= total()) return false;
    motion.begin(spread, (direction > 0) === !!section()?.rtl, columns() === 1);
    go(pos.index, pos.leaf);
    return true;
  }
  function preservePosition() {
    motion.cancel();
    const measured = layout(), visible = view();
    // Keep a single text anchor across slider drags and fullscreen resizes.
    // Entry starts and linked subpassages already have a stable URL target.
    if (measured && visible && Number(params.leaf) > 0)
      sizeAnchor ??= measured.readingStart(visible.current);
  }
  function changeTextSize(percent: number) {
    if (percent === textSize.value()) return;
    preservePosition();
    textSize.change(percent);
  }
  function releaseScreen() {
    setFullscreen(false);
    releaseFullscreen?.();
    releaseFullscreen = undefined;
  }
  function exitFullscreen() {
    preservePosition();
    releaseScreen();
    fullscreenButton?.focus({preventScroll:true});
  }
  function toggleFullscreen() {
    if (fullscreen()) return exitFullscreen();
    preservePosition();
    setFullscreen(true);
    releaseFullscreen = enterReaderFullscreen(exitFullscreen);
  }
  function destination(pos?: Position) {
    if (!pos || pos.index >= total()) return;
    const query = new URLSearchParams();
    if (pos.index) query.set("page", String(pos.index + 1));
    if (pos.leaf) query.set("leaf",String(pos.leaf));
    return "/epub/" + encodeURIComponent(p.alias) + (query.size ? "?" + query : "");
  }
  function go(index: number, leaf?: Position["leaf"], progress = 0) {
    if (index >= total() && index) return;
    sizeAnchor = undefined;
    if (mobile()) resetScroll(index,Number(leaf) || 0,progress);
    setParams({page:index ? String(index + 1) : undefined, leaf:leaf ? String(leaf) : undefined}, {scroll:false});
    if (drawer?.open) drawer.close();
  }
  publishBookPagination(() => {
    const next = destination(target(1));
    return {
      textSize: {...textSize, change:changeTextSize},
      previous: destination(target(-1)), next,
      previousTitle: "Previous spread", nextTitle: "Next spread",
      navigate: url => turn(url === next ? 1 : -1),
    };
  });
  onMount(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (fullscreen() && event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        exitFullscreen();
        return;
      }
      const direction = pageTurnDirection(event);
      if (direction && turn(direction)) event.preventDefault();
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
    const clearAnchor = () => { if (mobile()) resetScroll(); sizeAnchor = undefined; motion.cancel(); };
    window.addEventListener("popstate", clearAnchor);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("hashchange", fragment);
    document.addEventListener("focusin", focused);
    onCleanup(() => {
      window.removeEventListener("popstate", clearAnchor);
      window.removeEventListener("keydown", onKeyDown);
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
    motion.cancel();
    setPanel(kind);
    drawer.showModal();
    drawer.scrollTop = 0;
  }
  return <main class="epub-reader" data-reading-controls="" data-type={!book.error ? book()?.type : undefined}
    data-fullscreen={fullscreen() ? "" : undefined}>
    <BrowserTitle value={book.error ? "EPUB reader" : (book()?.title || "EPUB reader")} />
    <Show when={!book.error && !section.error} fallback={<p role="alert">Unable to open this EPUB. <button onClick={() => void refetch()}>Retry</button></p>}>
      <Show when={book()} fallback={<p role="status">Opening EPUB…</p>}>{publication => <>
        <header class="epub-toolbar">
          <div class="epub-toolbar-start">
            <a href={readerHref(bookPath(publication().type, p.alias))} aria-label="Back to book details" title="Back to book details">
              <Icon name="chevron-left"/><span>Book details</span>
            </a>
            <button onClick={() => showPanel("Contents")}><Icon name="list"/><span>Contents</span></button>
          </div>
          <h1>{publication().title}</h1>
          <div class="epub-toolbar-end">
            <button onClick={() => showPanel("Bookmarks")}><Icon name="bookmark"/><span>Bookmarks</span></button>
            <button ref={fullscreenButton} aria-label={fullscreenLabel()} title={fullscreenLabel()} onClick={toggleFullscreen}>
              <Icon name={fullscreen() ? "x-lg" : "arrows-fullscreen"}/>
            </button>
          </div>
        </header>
        <div ref={mountSpread} class="epub-spread" aria-label="Book pages" aria-busy={mobile() ? !visibleRow() || section.loading : !view()}
          style={{"--epub-turn":view()?.translate, "--epub-unit":textSize.scale() + "rem"}}>
          <For each={columns() === 2 ? [0,1] : [0]}>{side => {
            const leaf = () => view()?.leaves[side];
            const current = () => mobile() ? visibleRow()?.entry : leaf()?.entry;
            const mark = createMemo(() => {
              if (mobile()) {
                const row = visibleRow();
                if (row) return {id:row.entry.id,label:row.entry.label,progress:row.progress};
              }
              const visible = leaf();
              if (!visible) return;
              const {id, label} = visible.entry;
              return {id, label, leaf:Number(visible.position.leaf) || 0};
            });
            return <section class="epub-sheet" data-blank={current() ? undefined : ""}
              aria-label={current()?.label} tabindex={current() ? 0 : -1}>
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
                <Show when={mobile()} fallback={<Show when={tracks()[side]}>{html =>
                  <div class="epub-viewport" data-wide={!tracks()[1] ? "" : undefined}>
                    <div class="epub-flow" dir={section()?.rtl ? "rtl" : "ltr"} innerHTML={html()}/>
                  </div>
                }</Show>}>
                  <Show when={!section.loading && section()} keyed>{first =>
                    <Show when={jump()} keyed>{target =>
                      <EpubScroll book={publication()} first={first} index={target.index ?? offset()} leaf={target.leaf ?? (Number(params.leaf) || 0)}
                        progress={target.progress || 0} update={trackScroll}/>
                    }</Show>
                  }</Show>
                </Show>
              </div>
              <div class="epub-folio"><a href={current()?.href} title={current()?.label}>{current()?.folio}</a></div>
            </section>;
          }}</For>
        </div>
        <dialog ref={drawer} class="epub-drawer" aria-labelledby="epub-drawer-title" onClose={() => setPanel(undefined)}
          onClick={e => {if (e.target === drawer && e.clientX > drawer.getBoundingClientRect().right) drawer.close();}}>
          <DialogHeading titleId="epub-drawer-title" closeLabel="Close drawer" onClose={() => drawer.close()}>{panel()}</DialogHeading>
          <Show when={panel() === "Contents"} fallback={
            <Show when={marks().length} fallback={<p>Use the bookmark icon on a passage to save it here.</p>}>
              <For each={marks()}>{mark => {
                const index = publication().indices.get(mark.id) ?? -1;
                return <div class="epub-mark"><button disabled={index < 0} onClick={() => go(index, mark.leaf, mark.progress)}>{mark.label}{mark.progress ? " · " + Math.round(mark.progress/100) + "%" : mark.leaf ? " · " + (mark.leaf + 1) : ""}</button>
                  <button aria-label={"Remove bookmark for " + mark.label} onClick={() => bookmark(mark)}><Icon name="trash"/></button></div>;
              }}</For>
            </Show>}>
            <EpubContents chapters={publication().chapters} index={visibleRow()?.heading ?? view()?.headingIndex ?? offset()}
              selection={selectedHeading} select={heading => { selectedHeading = heading; go(heading.index); }}/>
          </Show>
        </dialog>
        <Show when={storageError()}><p role="status">{storageError()}</p></Show>
      </>}</Show>
    </Show>
  </main>;
}
