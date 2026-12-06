import { createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { Title } from "@solidjs/meta";
import { DialogHeading } from "../../shared/dialog-heading";
import { Icon } from "../../shared/icon";
import { openPublication } from "./epub-publication";
import "./epub-reader.css";

type Mark = {id:string; label:string};

export function EpubReader(p: {alias:string}) {
  const [mounted, setMounted] = createSignal(false);
  const [columns, setColumns] = createSignal(2);
  const [offset, setOffset] = createSignal(0);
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
    setOffset(index);
    if (drawer.open) drawer.close();
  }
  const total = () => book()?.pages.length || 0;
  return <main class="epub-reader">
    <Title>{book.error ? "EPUB reader" : (book()?.title || "EPUB reader")}</Title>
    <Show when={!book.error && !spread.error} fallback={<p role="alert">Unable to open this EPUB. <button onClick={() => {setOffset(0); void refetch();}}>Retry</button></p>}>
      <Show when={book()} fallback={<p role="status">Opening EPUB…</p>}>{publication => <>
        <header class="epub-toolbar">
          <button onClick={() => showPanel("Contents")}><Icon name="list"/> Contents</button>
          <h1>{publication().title}</h1>
          <button onClick={() => showPanel("Bookmarks")}><Icon name="bookmark"/> Bookmarks</button>
        </header>
        <div class="epub-spread" aria-label="Book pages" aria-busy={spread.loading}>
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
        <nav class="epub-pagination" aria-label="Reading navigation">
          <button disabled={!offset()} onClick={() => go(Math.max(0, offset() - columns()))}>‹ Previous</button>
          <span aria-live="polite">{offset()+1}{columns() === 2 && offset()+1 < total() ? "–" + (offset()+2) : ""} of {total()}</span>
          <button disabled={offset()+columns() >= total()} onClick={() => go(offset()+columns())}>Next ›</button>
        </nav>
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
