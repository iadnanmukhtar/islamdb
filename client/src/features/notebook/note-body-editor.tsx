import { createEffect, onCleanup, onMount } from "solid-js";
import { installWiki, caretRect } from "./note-wiki";
import { expandCommunityReference } from "../community/community-reference";
import { install, caretOffset } from "../community/share-editor";

export type NoteEditor = ReturnType<typeof install>;
export type NoteCaret = { offset: number; top: number };

export function previewCaret(
  body: string,
  preview: HTMLElement,
  event: MouseEvent,
): NoteCaret {
  const source = { value: body };
  const offset = caretOffset(source, preview, event);
  const range = caretOffset(source, preview, null, offset);
  return { offset, top: range?.getBoundingClientRect().top ?? event.clientY };
}

function restoreCaret(
  source: HTMLTextAreaElement,
  editor: NoteEditor,
  paper: HTMLElement,
  caret: NoteCaret,
) {
  if (editor?.mode === "rich") {
    editor.restoreSourceSelection(caret.offset, caret.offset);
  } else {
    source.focus({ preventScroll: true });
    source.setSelectionRange(caret.offset, caret.offset);
  }
  const align = () => {
    if (!source.isConnected) return;
    const selection = window.getSelection();
    const rect = source.hidden && selection?.rangeCount
      ? selection.getRangeAt(0).getBoundingClientRect()
      : caretRect(source, caret.offset);
    paper.scrollTop += rect.top - caret.top;
  };
  align();
  const frame = requestAnimationFrame(align);
  onCleanup(() => cancelAnimationFrame(frame));
}

export function NoteBodyEditor(p: {
  body: string;
  modeSlot: HTMLElement;
  caret?: NoteCaret;
  paper: HTMLElement;
  ready: (editor?: NoteEditor) => void;
  search: (query: string) => Promise<{ notes: { title: string }[] }>;
  change: (text: string) => void;
}) {
  let source!: HTMLTextAreaElement, popup!: HTMLDivElement;

  let lastBody = p.body;
  onMount(() => {
    const disposeWiki = installWiki(source, popup, p.search);
    const editor = install(source, p.modeSlot);
    if (p.caret) restoreCaret(source, editor, p.paper, p.caret);
    createEffect(() => {
      if (lastBody === p.body) return;
      source.value = lastBody = p.body;
      editor?.hydrate();
    });
    p.ready(editor);
    onCleanup(disposeWiki);
    onCleanup(() => {
      p.ready(undefined);
      editor?.dispose();
    });
  });
  return (
    <div class="notebook-edit-body">
      <textarea
        ref={source}
        id="notebook-editor"
        data-article-editor
        dir="auto"
        rows="10"
        value={p.body}
        aria-label="Markdown"
        aria-autocomplete="list"
        aria-controls="notebook-wiki-options"
        aria-expanded="false"
        placeholder="Write your note…"
        onInput={(e) => {
          p.change(lastBody = e.currentTarget.value);
          void expandCommunityReference(e.currentTarget, e as InputEvent);
        }}
      />
      <div
        ref={popup}
        id="notebook-wiki-options"
        class="notebook-wiki-options ux-menu-list"
        role="listbox"
        aria-label="Link to a note"
        hidden
      />
    </div>
  );
}
