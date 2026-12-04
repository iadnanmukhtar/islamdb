import { noteFootnoteChanges, applyFootnoteChanges } from "./note-footnotes";
import { createEffect, onCleanup, onMount } from "solid-js";
import { EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, placeholder, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import { communityReferenceEdits } from "../community/community-reference";
import { wikiContext, wikiReplacement } from "./note-wiki";
import { pairEmphasis, continueList, indentList } from "./note-beta-input";
import { liveMarkdown } from "./note-live-markdown";
import { NoteFindReplace } from "./note-find-replace";
import { formatBeta } from "./note-beta-format";
import type { NoteCaret } from "./note-body-editor";

export default function NoteBetaEditor(p: {
  body: string;
  report: (message: string) => void;
  search: (q: string) => Promise<{ notes: { title: string }[] }>;
  caret?: NoteCaret;
  paper: HTMLElement;
  change: (text: string) => void;
  ready: (
    editor?: {
      format: (command: string, value?: string) => void;
    },
    root?: HTMLElement,
  ) => void;
}) {
  let root!: HTMLDivElement, view!: EditorView;
  let openFind!: (replace: boolean) => void;
  async function toolbar(command: string, value?: string) {
    if (command === "find") return openFind(false);
    if (command !== "paste" && command !== "copy")
      return formatBeta(view, command, value);
    const { doc, selection } = view.state;
    const { from, to } = selection.main;
    view.focus();
    try {
      if (command === "copy") {
        if (from === to) return p.report("Select text to copy.");
        await navigator.clipboard.writeText(view.state.sliceDoc(from, to));
        if (root.isConnected) p.report("Copied to clipboard.");
      } else {
        const text = await navigator.clipboard.readText();
        if (
          !root.isConnected ||
          doc !== view.state.doc ||
          !selection.eq(view.state.selection) ||
          !text
        )
          return;
        view.dispatch({
          ...view.state.replaceSelection(text),
          scrollIntoView: true,
          userEvent: "input.paste",
        });
      }
    } catch {
      const modifier = /Mac|iPhone|iPad/.test(navigator.platform)
        ? "⌘"
        : "Ctrl+";
      if (root.isConnected)
        p.report(
          "Clipboard access is unavailable. Use " +
            modifier +
            (command === "copy" ? "C to copy." : "V to paste."),
        );
    }
  }
  onMount(() => {
    const initial = p.body;
    const separator = initial.includes("\r\n") ? "\r\n" : "\n";
    const caret = p.caret;
    const anchor = initial
      .slice(0, caret?.offset ?? 0)
      .replace(/\r\n/g, "\n").length;
    view = new EditorView({
      parent: root,
      state: EditorState.create({
        doc: initial,
        selection: { anchor },
        extensions: [
          history(),
          lineNumbers({
            domEventHandlers: {
              mousedown(view, line, event) {
                if (!(event instanceof MouseEvent) || event.button !== 0)
                  return false;
                const anchor = event.shiftKey
                  ? view.state.selection.main.anchor
                  : line.from;
                view.dispatch({
                  selection: { anchor, head: line.from },
                  userEvent: "select.pointer",
                });
                view.focus();
                return true;
              },
            },
          }),
          EditorView.lineWrapping,
          EditorView.perLineTextDirection.of(true),
          EditorView.contentAttributes.of({
            "aria-label": "Live Markdown note",
            "aria-multiline": "true",
            role: "textbox",
          }),
          placeholder("Write your note…"),
          liveMarkdown,
          pairEmphasis,
          autocompletion({
            override: [
              async (context) => {
                const text = context.state.doc.toString();
                const wiki = wikiContext(text, context.pos);
                if (!wiki) return null;
                const result = await p.search(wiki.query);
                if (context.aborted) return null;
                return {
                  from: wiki.start,
                  to: wikiReplacement(text, wiki, "").end,
                  filter: false,
                  options: result.notes.map((note) => ({
                    label: note.title,
                    apply: wikiReplacement(text, wiki, note.title).text,
                  })),
                };
              },
            ],
          }),
          keymap.of([
            {
              key: "Mod-f",
              run: () => {
                openFind(false);
                return true;
              },
            },
            {
              key: "Ctrl-h",
              mac: "Mod-Alt-f",
              run: () => {
                openFind(true);
                return true;
              },
            },
            ...completionKeymap,
            { key: "Enter", run: continueList },
            {
              key: "Tab",
              run: (view) => indentList(view, false),
              shift: (view) => indentList(view, true),
            },
            ...[
              ["Mod-Shift-h", "highlight"],
              ["Mod-Shift-x", "strikeThrough"],
              ["Mod-b", "bold"],
              ["Mod-i", "italic"],
              ["Mod-u", "underline"],
            ].map(([key, command]) => ({
              key,
              run: (view: EditorView) => {
                formatBeta(view, command);
                return true;
              },
            })),
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (
              !update.docChanged ||
              update.transactions.some((tr) =>
                tr.annotation(Transaction.remote),
              )
            )
              return;
            const doc = update.state.doc;
            p.change(doc.sliceString(0, undefined, separator));
            const at = update.state.selection.main.head - 1;
            if (
              at < 0 ||
              doc.sliceString(at, at + 1) !== "\n" ||
              !update.transactions.some((tr) => tr.isUserEvent("input.type"))
            )
              return;
            void communityReferenceEdits(doc.toString(), at).then((edits) => {
              if (edits?.length && root.isConnected && view.state.doc === doc)
                view.dispatch({
                  changes: edits.map((edit) => ({
                    from: edit.start,
                    to: edit.end,
                    insert: edit.text,
                  })),
                });
            });
          }),
        ],
      }),
    });
    p.ready({ format: toolbar }, root);
    view.focus();
    if (caret)
      view.requestMeasure({
        read: (v) => v.coordsAtPos(anchor)?.top,
        write: (top) => {
          if (top != null) p.paper.scrollTop += top - caret.top;
        },
      });
    createEffect(() => {
      const next = p.body;
      if (view.state.doc.sliceString(0, undefined, separator) !== next) {
        const doc = view.state.doc.toString();
        const tidy = noteFootnoteChanges(doc);
        view.dispatch({
          changes: tidy.length && applyFootnoteChanges(doc,tidy) === next.replace(/\r\n/g,"\n")
            ? tidy : { from: 0, to: view.state.doc.length, insert: next },
          annotations: [
            Transaction.remote.of(true),
            Transaction.addToHistory.of(false),
          ],
        });
      }
    });
    onCleanup(() => {
      p.ready(undefined);
      view.destroy();
    });
  });
  return (
    <>
      <div
        ref={root}
        class="notebook-edit-body notebook-live-editor notebook-markdown"
      />
      <NoteFindReplace
        view={() => view}
        body={p.body}
        register={(open) => {
          openFind = open;
        }}
      />
    </>
  );
}
