import { noteFootnoteChanges, applyFootnoteChanges } from "./note-footnotes";
import { createEffect, onCleanup, onMount } from "solid-js";
import { EditorState, Transaction } from "@codemirror/state";
import { EditorView, keymap, placeholder, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import { inlineImage, mediaId, mediaLimit } from "../../../../shared/notebook-media";
import { notebookResponse, notebookJson } from "./notebook-request";
import { wikiContext, wikiReplacement } from "./note-wiki";
import { pairEmphasis, continueList, indentList } from "./note-beta-input";
import { expandReference, referenceAt, liveMarkdown } from "./note-live-markdown";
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
  let picker!: HTMLInputElement;
  const uploads = new Set<{from: number; to: number}>();
  async function attach(files: File[], from: number, to = from) {
    const target = {from, to};
    uploads.add(target);
    const failures: string[] = [];
    try {
      for (const file of files) {
        if (!root.isConnected) break;
        try {
          if (file.size > mediaLimit) throw Error("The attachment limit is 20 MiB per file.");
          p.report("Uploading " + file.name + "…");
          const params = new URLSearchParams({name: file.name, type: file.type});
          const result = await notebookJson("/notebook/media?" + params, "POST", file);
          if (!root.isConnected) {
            const id = mediaId(result.url);
            if (id) await notebookResponse("/notebook/media/" + id, "DELETE");
            break;
          }
          const label = file.name.replace(/[\\[\]*_`|<>~]/g, char => "\\" + char);
          const insert = (result.image ? "!" : "") + "[" + label + "](" + result.url + ")\n";
          const selection = view.state.selection.main;
          const move = selection.from === target.from && selection.to === target.to;
          const end = target.from + insert.length;
          view.dispatch({changes: {from: target.from, to: target.to, insert},
            ...(move && {selection: {anchor: end}}), userEvent: "input.attachment"});
          target.from = target.to = end;
        } catch (error) {
          failures.push(file.name + " — " + (error instanceof Error ? error.message : "Upload failed."));
        }
      }
      if (root.isConnected) p.report(failures.join(" ") || "Attached to your note.");
    } finally { uploads.delete(target); }
  }
  async function toolbar(command: string, value?: string) {
    if (command === "uploadImage" || command === "uploadFile") {
      picker.accept = command === "uploadImage" ? "image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp" : "";
      picker.click();
      return;
    }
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
        let text = "";
        if (navigator.clipboard.read) {
          const items = await navigator.clipboard.read();
          const images: File[] = [];
          for (const item of items) {
            const type = item.types.find(type => inlineImage.test(type));
            if (type) images.push(new File([await item.getType(type)], "Pasted image." + type.slice(6), {type}));
            else if (item.types.includes("text/plain")) text += await (await item.getType("text/plain")).text();
          }
          if (images.length && root.isConnected && doc === view.state.doc) return attach(images,from,to);
        } else text = await navigator.clipboard.readText();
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
    const pending = new Set<{from: number; ref: string}>();
    async function expand(from: number, ref: string) {
      if (referenceAt(view.state, from) !== ref ||
          [...pending].some(job => job.from === from && job.ref === ref)) return;
      const job = {from, ref};
      pending.add(job);
      try {
        const result = await notebookJson("/notebook/reference-text?reference=" + encodeURIComponent(ref));
        if (!root.isConnected || !pending.has(job) || referenceAt(view.state, job.from) !== ref) return;
        view.dispatch({changes:{from:job.from, to:job.from + ref.length, insert:"\n\n" + result.markdown + "\n\n"}, userEvent:"input.reference"});
      } catch (error) {
        if (root.isConnected && pending.has(job)) p.report(error instanceof Error ? error.message : "Couldn’t expand " + ref);
      } finally {
        pending.delete(job);
      }
    }
    view = new EditorView({
      parent: root,
      state: EditorState.create({
        doc: initial,
        selection: { anchor },
        extensions: [
          history(),
          EditorView.domEventHandlers({
            paste(event, editor) {
              const files = Array.from(event.clipboardData?.files || []);
              if (!files.length) return false;
              event.preventDefault();
              const {from,to} = editor.state.selection.main;
              void attach(files,from,to);
              return true;
            },
            dragover(event) {
              if (!event.dataTransfer?.types.includes("Files")) return false;
              event.preventDefault();
              return true;
            },
            drop(event, editor) {
              const files = Array.from(event.dataTransfer?.files || []);
              if (!files.length) return false;
              event.preventDefault();
              const at = editor.posAtCoords({x:event.clientX,y:event.clientY}) ?? editor.state.selection.main.head;
              editor.focus();
              editor.dispatch({selection:{anchor:at}});
              void attach(files,at);
              return true;
            }
          }),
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
          expandReference.of(expand),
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
            if (!update.docChanged) return;
            for (const target of uploads) {
              const touched = update.changes.touchesRange(target.from, target.to);
              target.from = update.changes.mapPos(target.from, 1);
              target.to = touched ? target.from : update.changes.mapPos(target.to, 1);
            }
            for (const job of pending) {
              if (update.changes.touchesRange(job.from, job.from + job.ref.length) &&
                  update.changes.mapPos(job.from + job.ref.length, -1) - update.changes.mapPos(job.from, 1) !== job.ref.length)
                pending.delete(job);
              else job.from = update.changes.mapPos(job.from, 1);
            }
            if (update.transactions.some(tr => tr.annotation(Transaction.remote))) return;
            const doc = update.state.doc;
            p.change(doc.sliceString(0, undefined, separator));
            if (!update.transactions.some(tr => tr.isUserEvent("input.type") ||
                tr.isUserEvent("input.paste") || tr.annotation(Transaction.userEvent) === "input")) return;
            update.changes.iterChanges((_from, _to, start, _end, inserted) => {
              let newline = start;
              for (let i = 1; i < inserted.lines; i++) {
                newline += inserted.line(i).length;
                const line = doc.lineAt(newline);
                const ref = line.text.trim();
                const from = line.from + line.text.indexOf(ref);
                if (ref && referenceAt(update.state, from) === ref) void expand(from, ref);
                newline++;
              }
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
      <input hidden type="file" multiple ref={picker} onChange={() => {
        const files = Array.from(picker.files || []);
        picker.value = "";
        const {from,to} = view.state.selection.main;
        view.focus();
        if (files.length) void attach(files,from,to);
      }} />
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
