import { createEffect, createMemo, createSignal, Index, onCleanup, onMount, Show } from "solid-js";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorState, type Range } from "@codemirror/state";
import { Decoration, EditorView, highlightActiveLine, keymap } from "@codemirror/view";
import type { PassageHeading, PassageOutline } from "../../../../shared/quran-passages";
import { Icon } from "../../shared/icon";
import { matchingPassages, passageGroups, passageName, passageRef } from "./passage-draft";
import { continueList, indentMarkdown } from "../markdown-editor/live-markdown-input";
import { parsePassageList, passageList, passagePrefix } from "./passage-list";
import "./passage-list-editor.css";

export type ListActions = { review: () => void; cancel: () => void; changed: () => boolean };

const section = Decoration.line({ class: "outline-section" });
const passage = Decoration.line({ class: "outline-passage" });
const marker = Decoration.mark({ class: "outline-start" });
const listStyles = EditorView.decorations.compute(["doc"], ({ doc }) => {
  const styles: Range<Decoration>[] = [];
  for (let i = 1; i <= doc.lines; i++) {
    const { from, text } = doc.line(i);
    const match = passagePrefix.exec(text);
    if (!match) continue;
    styles.push((match[1] ? passage : section).range(from));
    styles.push(marker.range(from + match[1].length, from + match[0].length));
  }
  return Decoration.set(styles, true);
});

export default function PassageListEditor(p: {
  surah: number;
  draft: Pick<PassageOutline, "first" | "last" | "headings">;
  focus: string;
  ready: (editor?: ListActions) => void;
  preview: (headings: PassageHeading[]) => void;
  visual: (next?: { headings: PassageHeading[]; focus: string }) => void;
}) {
  // Resolve identities against the snapshot taken on entry. Intermediate
  // keystrokes must not remove headings or replace the visual undo history.
  const draft = p.draft;
  const initial = passageList(draft.headings);
  const original = { headings: draft.headings, lines: draft.headings.map((_, i) => i + 1) };
  const [outline, setOutline] = createSignal(original);
  const [error, setError] = createSignal("");
  const [filter, setFilter] = createSignal("");
  const [copyStatus, setCopyStatus] = createSignal("");
  const [line, setLine] = createSignal(1);
  const active = createMemo(() => Math.max(0, outline().lines.findLastIndex(n => n <= line())));
  const current = () => outline().headings[active()];
  const matches = createMemo(() => matchingPassages(passageGroups(outline().headings), filter(), p.surah));
  const untitled = () => outline().headings.find(h => !h.title.trim() && !h.title_en.trim());
  let host!: HTMLDivElement, tree!: HTMLDivElement, view: EditorView;
  let copied: ReturnType<typeof setTimeout> | undefined;
  const text = () => view.state.doc.toString();
  const changed = () => text() !== initial;
  function validate() {
    setCopyStatus("");
    try {
      const source = text();
      const result = source === initial ? original : parsePassageList(source, draft);
      setOutline(result);
      p.preview(result.headings);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function review() {
    if (error()) return view.focus();
    p.visual({ headings: outline().headings, focus: (untitled() ?? current()).id });
  }
  function cancel() {
    if (!changed() || window.confirm("Discard Markdown edits and return to your visual draft?")) p.visual();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      setCopyStatus("Copied");
    } catch {
      setCopyStatus("Copy failed");
    }
    clearTimeout(copied);
    copied = setTimeout(() => setCopyStatus(""), 2400);
  }
  function jump(index: number) {
    if (error() || index < 0) return;
    const row = view.state.doc.line(outline().lines[index]);
    const anchor = row.from + row.text.search(/\d/);
    view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: "center" }) });
    view.focus();
  }
  onMount(() => {
    view = new EditorView({
      doc: initial, parent: host,
      extensions: [
        EditorView.contentAttributes.of({
          "aria-label": "Surah outline Markdown", spellcheck: "false", autocorrect: "off", autocapitalize: "off",
        }),
        listStyles, highlightActiveLine(), EditorView.lineWrapping, EditorState.tabSize.of(2), history(),
        keymap.of([
          { key: "Enter", run: continueList },
          { key: "Tab", run: v => indentMarkdown(v, false), shift: v => indentMarkdown(v, true) },
          ...defaultKeymap, ...historyKeymap,
        ]),
        EditorView.updateListener.of(update => {
          if (update.docChanged) validate();
          if (update.docChanged || update.selectionSet)
            setLine(update.state.doc.lineAt(update.state.selection.main.head).number);
        }),
      ],
    });
    p.ready({ review, cancel, changed });
    jump(draft.headings.findIndex(h => h.id === p.focus));
  });
  createEffect(() => {
    active();
    filter();
    const frame = requestAnimationFrame(() => tree.querySelector(".active")?.scrollIntoView({ block: "nearest" }));
    onCleanup(() => cancelAnimationFrame(frame));
  });
  onCleanup(() => {
    clearTimeout(copied);
    p.ready(undefined);
    view?.destroy();
  });
  return <>
    <div class="split list-split">
      <div class="tree list-preview">
        <div class="tools">
          <strong>Outline preview</strong>
          <div class="search"><Icon name="search"/><input type="search" aria-label="Find a title or ayah"
            placeholder="Find a title or ayah" value={filter()} onInput={e => setFilter(e.currentTarget.value)}/></div>
        </div>
        <div class="hierarchy" ref={tree}>
          <Index each={matches()} fallback={<span>No matching headings</span>}>{h =>
            <button class={"entry lv" + h().level} classList={{active:current() === h()}}
              aria-pressed={current() === h()} disabled={!!error()} onClick={() => jump(outline().headings.indexOf(h()))}>
              <span class="level">H{h().level}</span>
              <span class="name" dir="auto">{passageName(h())}</span>
              <span class="ref">{passageRef(p.surah, h())}</span>
            </button>}
          </Index>
        </div>
      </div>
      <div class="list-panel">
        <div class="edithead"><strong>Surah outline</strong>
          <button class="btn btn-sm btn-outline-secondary" onClick={copy}><Icon name="clipboard"/>{copyStatus() || "Copy list"}</button>
        </div>
        <div class="list-source" ref={host} dir="ltr"/>
        <div class="sub">Start each line with a dash, the first ayah and an English title. Indent passages under their section.</div>
      </div>
    </div>
    <Show when={error()}><div role="alert">{error()} Showing the last valid outline.</div></Show>
    <div class="actions">
      <Show when={!error()}>
        <Show when={untitled()} fallback={<span class="valid"><Icon name="check-circle-fill"/>All {draft.last} ayat covered in order</span>}>
          {heading => <span class="sub">Add a title for ayah {heading().start} here or in Visual before saving.</span>}
        </Show>
      </Show>
      <button class="btn btn-sm plain" onClick={cancel}>Cancel</button>
      <button class="btn btn-sm btn-primary" disabled={!!error()} onClick={review}>Review changes</button>
    </div>
  </>;
}
