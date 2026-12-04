import { createMemo, createSignal, createUniqueId, For, onMount, Show } from "solid-js";
import { normalizeSearch } from "../../../../shared/notebook-tags";
import type { Row } from "../../shared/data";
import { notebookJson } from "./notebook-request";
import { noteBodyTags } from "./note-renderer";
import { splitNoteFrontmatter } from "./note-frontmatter";

export function NoteTagInput(p: {
  initial: string[]; inline: string[]; notes: Row[]; signed: boolean;
  commit: (tags: string[]) => void;
}) {
  let input!: HTMLInputElement;
  const id = createUniqueId();
  const [draft, setDraft] = createSignal(p.initial.join(" "));
  const [caret, setCaret] = createSignal(draft().length);
  const [active, setActive] = createSignal(0);
  const [dismissed, setDismissed] = createSignal(false);
  const [remote, setRemote] = createSignal<string[]>([]);
  const clean = (s: string) => s.replace(/^#/, "");
  const split = (s: string) => s.split(/[\s,]+/u).map(clean).filter(Boolean);
  const known = createMemo(() => {
    const tags = new Map<string,string>();
    for (const note of p.notes) {
      const labels: string[] = note.hashtags && !note.dirty ? note.hashtags :
        noteBodyTags(splitNoteFrontmatter(note.markdown || "").body, note.tags || []);
      for (const tag of labels) tags.set(normalizeSearch(tag), tag);
    }
    for (const tag of [...p.initial, ...p.inline, ...remote()]) {
      if (!tags.has(normalizeSearch(tag))) tags.set(normalizeSearch(tag), tag);
    }
    return tags;
  });
  const token = createMemo(() => {
    const before = draft().slice(0, caret());
    const prefix = /[^\s,]*$/u.exec(before)![0];
    const suffix = /^[^\s,]*/u.exec(draft().slice(caret()))![0];
    return {start: before.length - prefix.length, end: caret() + suffix.length, prefix: normalizeSearch(clean(prefix))};
  });
  const matches = createMemo(() => {
    const {start,end,prefix} = token();
    if (!prefix || dismissed()) return [];
    const used = new Set([...p.inline, ...split(draft().slice(0,start) + " " + draft().slice(end))].map(normalizeSearch));
    return [...known()].filter(([key]) => key.startsWith(prefix) && !used.has(key))
      .sort(([a],[b]) => Number(b === prefix) - Number(a === prefix) || a.localeCompare(b))
      .slice(0,8).map(([,label]) => label);
  });
  function refresh() {
    setDraft(input.value);
    setCaret(input.selectionStart ?? input.value.length);
    setActive(0);
    setDismissed(false);
  }
  function choose(tag: string) {
    const {start,end} = token();
    const next = draft().slice(end);
    const gap = /^[\s,]/u.test(next) ? "" : " ";
    input.value = draft().slice(0,start) + tag + gap + next;
    const pos = start + tag.length + 1;
    input.setSelectionRange(pos,pos);
    refresh();
    setDismissed(true);
  }
  onMount(() => {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    setDismissed(true);
    if (p.signed && navigator.onLine)
      void notebookJson("/notebook/tags").then(result => setRemote(result.tags.map((item: {tag:string}) => item.tag))).catch(() => {});
  });
  return <>
    <input ref={input} class="form-control" role="combobox" aria-autocomplete="list"
      aria-label="Tags separated by spaces" placeholder="Add tags separated by spaces"
      aria-expanded={!!matches().length} aria-controls={id} autocomplete="off"
      aria-activedescendant={matches()[active()] ? id + "-" + active() : undefined}
      value={draft()} onInput={refresh} onClick={refresh}
      onKeyUp={e => { if (["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) refresh(); }}
      onBlur={() => {
        const tags = new Map<string,string>();
        for (const tag of split(input.value)) {
          const key = normalizeSearch(tag);
          if (key && !tags.has(key)) tags.set(key, known().get(key) || tag);
        }
        p.commit([...tags.values()]);
      }}
      onKeyDown={e => {
        if (e.isComposing) return;
        const options = matches();
        if (options.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
          e.preventDefault();
          setActive((active() + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
        } else if (options.length && e.key === "Escape") {
          e.preventDefault(); e.stopPropagation(); setDismissed(true);
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (options[active()]) choose(options[active()]);
          else input.blur();
        }
      }} />
    <Show when={matches().length}>
      <div class="notebook-tag-options" id={id} role="listbox" aria-label="Matching notebook tags">
        <For each={matches()}>{(tag,i) =>
          <div id={id + "-" + i()} role="option" aria-selected={i() === active()}
            onMouseDown={e => e.preventDefault()} onClick={() => choose(tag)}>{tag}</div>
        }</For>
      </div>
    </Show>
  </>;
}
