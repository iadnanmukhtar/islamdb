import { useSearchParams } from "@solidjs/router";
import { publishBookPagination } from "./book-pagination";
import { pageTurnDirection } from "./page-turn-key";
import { createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { Title } from "@solidjs/meta";
import { DialogHeading } from "../../shared/dialog-heading";
import { Icon } from "../../shared/icon";
import { openPublication } from "./epub-publication";
import "./epub-reader.css";

type Mark = {id:string; label:string};

function fitSpread(element: HTMLElement) {
  const measure = () => {
    const dock = document.querySelector(".reading-dock");
    const bottom = dock?.getBoundingClientRect().top ?? innerHeight;
    const top = element.getBoundingClientRect().top + scrollY;
    element.style.setProperty("--epub-page-height", Math.max(160, bottom - top - 16) + "px");
  };
  onMount(() => {
    measure();
    const observer = new ResizeObserver(measure);
    for (const node of [element.previousElementSibling, document.querySelector(".reading-dock"), document.querySelector(".site-header")])
      if (node) observer.observe(node);
    window.addEventListener("resize", measure);
    onCleanup(() => { observer.disconnect(); window.removeEventListener("resize", measure); });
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
  function target(direction: number) {
    const index = Math.max(0, offset() + direction * columns());
    return index !== offset() && index < total() ? index : undefined;
  }
  const destination = (index: number | undefined) => index === undefined ? undefined :
    "/epub/" + encodeURIComponent(p.alias) + "?page=" + (index + 1);
  publishBookPagination(() => ({
    previous: destination(target(-1)), next: destination(target(1)),
    previousTitle: "Previous spread", nextTitle: "Next spread",
    navigate: url => go(Number(new URL(url, location.origin).searchParams.get("page")) - 1),
  }));
  onMount(() => {
    function turn(event: KeyboardEvent) {
      const direction = pageTurnDirection(event);
      if (!direction) return;
      const index = target(direction);
      if (index === undefined) return;
      event.preventDefault();
      go(index);
    }
    window.addEventListener("keydown", turn);
    onCleanup(() => window.removeEventListener("keydown", turn));
  });
  const [spread] = createResource(() => {
    const publication = book.error ? undefined : book();
    return publication && {publication, offset:offset(), width:columns()};
  }, s => s.publication.spread(s.offset, s.width));
  function bookmark(mark: Mark) {
    const next = marks().some(m => m.id === mark.id) ? marks().filter(m => m.id !== mark.id) : [...marks(), mark];
    setMarks(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setStorageError(""); }
    catch { setStorageError("Bookmarks are available for this visit. Browser storage is unavailable."); }
  }
  function showPanel(kind: "Contents"|"Bookmarks") {
    setPanel(kind);
    drawer.showModal();
  }
  function go(index: number) {
    setParams({page:index ? String(index + 1) : undefined}, {scroll:false});
    if (drawer?.open) drawer.close();
  }

  return <main class="epub-reader">
    <Title>{book.error ? "EPUB reader" : (book()?.title || "EPUB reader")}</Title>
    <Show when={!book.error && !spread.error} fallback={<p role="alert">Unable to open this EPUB. <button onClick={() => {go(0); void refetch();}}>Retry</button></p>}>
      <Show when={book()} fallback={<p role="status">Opening EPUB…</p>}>{publication => <>
        <header class="epub-toolbar">
          <button onClick={() => showPanel("Contents")}><Icon name="list"/> Contents</button>
          <h1>{publication().title}</h1>
          <button onClick={() => showPanel("Bookmarks")}><Icon name="bookmark"/> Bookmarks</button>
        </header>
        <div ref={fitSpread} class="epub-spread" aria-label="Book pages" aria-busy={spread.loading}>
          <For each={spread()}>{page => <section class="epub-sheet" aria-label={page.label} tabindex="0">
            <div class="epub-sheet-tools"><small>{page.chapter}</small>
              <button aria-label={"Bookmark " + page.label} aria-pressed={marks().some(m => m.id === page.id)}
                onClick={() => bookmark({id:page.id,label:page.label})}>
                <Icon name={marks().some(m => m.id === page.id) ? "bookmark-fill" : "bookmark"}/>
              </button>
            </div>
            <div class="epub-text" innerHTML={page.html}/>
          </section>}</For>
        </div>
        <dialog ref={drawer} class="epub-drawer" aria-labelledby="epub-drawer-title"
          onClick={e => {if (e.target === drawer && e.clientX > drawer.getBoundingClientRect().right) drawer.close();}}>
          <DialogHeading titleId="epub-drawer-title" closeLabel="Close drawer" onClose={() => drawer.close()}>{panel()}</DialogHeading>
          <Show when={panel() === "Contents"} fallback={
            <Show when={marks().length} fallback={<p>Use the bookmark icon on a passage to save it here.</p>}>
              <For each={marks()}>{mark => {
                const index = publication().pages.findIndex(page => page.id === mark.id);
                return <div class="epub-mark"><button disabled={index < 0} onClick={() => go(index)}>{mark.label}</button>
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
