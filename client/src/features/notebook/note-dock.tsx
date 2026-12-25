import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import Dexie from "dexie";
import { db, type Row } from "../../shared/data";
import sticky from "../../shared/icons/sticky.svg?raw";
import { excerpt } from "./note-excerpt";
import { splitNoteFrontmatter } from "./note-frontmatter";
import { cardTags } from "./note-tag-rename";

const papers = ["#e8eee5", "#fff8db", "#e3eafa", "#f6e4dc", "#ede7f6"];
const title = (note?: Row) => note?.title || note?.source_title || "Untitled note";

export function NoteDock(p: {
  owner: string;
  keys: string[];
  mini?: string;
  drafts: ReadonlyMap<string, Row>;
  restore: (key: string) => void;
}) {
  let dock!: HTMLDivElement;
  const [notes, setNotes] = createSignal(new Map<string, Row>());
  const [limit, setLimit] = createSignal(5);
  const [preview, setPreview] = createSignal("");
  const [more, setMore] = createSignal(false);
  const minimized = createMemo(() => p.keys.filter(key => key !== p.mini));
  const visible = createMemo(() => minimized().slice(0, minimized().length > limit() ? limit() - 1 : limit()));
  const overflow = () => minimized().slice(visible().length);
  const note = (key: string) => notes().get(key) ?? p.drafts.get(key);
  const color = (key: string) => papers[p.keys.indexOf(key) % papers.length];
  let hold: ReturnType<typeof setTimeout> | undefined;
  let held = false;
  function dismiss() {
    clearTimeout(hold);
    setPreview("");
    setMore(false);
  }
  function restore(key: string) {
    dismiss();
    p.restore(key);
  }
  function peek(key: string, button: HTMLElement) {
    setMore(false);
    const rect = button.getBoundingClientRect();
    dock.style.setProperty("--tip", (dock.getBoundingClientRect().right - rect.left - rect.width / 2) + "px");
    setPreview(key);
  }
  createEffect(() => {
    const owner = p.owner;
    const keys = minimized();
    dismiss();
    if (!keys.length) return;
    const subscription = Dexie.liveQuery(() => db.notes.bulkGet(keys.map(key => [owner, key]))).subscribe({
      next: rows => setNotes(new Map(rows.flatMap((row,i) => row ? [[keys[i], row] as const] : []))),
      error: () => setNotes(new Map()),
    });
    onCleanup(() => subscription.unsubscribe());
  });
  onMount(() => {
    function resize() {
      dismiss();
      setLimit(innerWidth < 375 ? 3 : innerWidth < 576 ? 4 : 5);
    }
    function outside(e: Event) {
      if (!dock?.contains(e.target as Node)) dismiss();
    }
    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    onCleanup(() => {
      clearTimeout(hold);
      window.removeEventListener("resize", resize);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
    });
  });
  return <Show when={minimized().length > 0}>
    <div ref={dock} class="notebook-dock" role="group" aria-label="Minimized notes"
      onKeyDown={e => { if (e.key === "Escape") dismiss(); }}
      onPointerLeave={e => { if (e.pointerType === "mouse") setPreview(""); }}>
      <For each={visible()}>{key =>
        <button type="button" class="notebook-restore" style={{"--paper-tint":color(key)}}
          aria-label={"Restore note: " + title(note(key))}
          classList={{"is-previewed":preview() === key}}
          onPointerEnter={e => { if (e.pointerType === "mouse") peek(key, e.currentTarget); }}
          onFocus={e => { if (e.currentTarget.matches(":focus-visible")) peek(key,e.currentTarget); }}
          onPointerDown={e => {
            held = false;
            const button = e.currentTarget;
            if (e.pointerType === "touch") hold = setTimeout(() => { held = true; peek(key,button); }, 450);
          }}
          onPointerUp={() => clearTimeout(hold)}
          onPointerCancel={() => clearTimeout(hold)}
          onContextMenu={e => e.preventDefault()}
          onClick={e => { if (!held || !e.detail) restore(key); held = false; }}>
          <span aria-hidden="true" innerHTML={sticky} />
          <span class="visually-hidden">{title(note(key))}</span>
        </button>
      }</For>
      <Show when={overflow().length > 0}>
        <button type="button" class="notebook-dock-more" aria-label="More minimized notes"
          aria-expanded={more()} onPointerEnter={() => setPreview("")}
          onClick={() => { setPreview(""); setMore(!more()); }}>+{overflow().length}</button>
        <Show when={more()}>
          <div class="notebook-dock-list">
            <For each={overflow()}>{key =>
              <button type="button" onClick={() => restore(key)} style={{"--paper-tint":color(key)}}>
                <span aria-hidden="true" innerHTML={sticky} /><bdi>{title(note(key))}</bdi>
              </button>
            }</For>
          </div>
        </Show>
      </Show>
      <Show when={preview()} keyed>{key => {
        const data = () => note(key);
        const text = createMemo(() => {
          const { body } = splitNoteFrontmatter(data()?.markdown || "");
          return excerpt(body.replace(/\n(?:[ \t]*#[^\s#]+)+\s*$/u, ""), data()?.html);
        });
        return <button type="button" class="notebook-dock-preview" style={{"--paper-tint":color(key)}}
          onClick={() => restore(key)}>
          <strong><i class="bi bi-sticky" aria-hidden="true" /><bdi>{title(data())}</bdi></strong>
          <Show when={text()}><span dir="auto">{text()}</span></Show>
          <Show when={data()}>{row => <div>
            <For each={cardTags(row()).slice(0,3)}>{tag => <bdi class="ux-pill">{tag}</bdi>}</For>
          </div>}</Show>
        </button>;
      }}</Show>
    </div>
  </Show>;
}
