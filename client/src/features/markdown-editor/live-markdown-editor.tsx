import { SlashMenu, type RegisterDemo } from "../notebook/slash-menu";
import type { NotebookSearch } from "../notebook/note-search";
import type { MarkdownControls } from "./editor";
import { noteFootnoteChanges, applyFootnoteChanges } from "../notebook/note-footnotes";
import { createSignal, Show, createEffect, on, onCleanup, onMount } from "solid-js";
import { Compartment, EditorState, Transaction } from "@codemirror/state";
import { EditorView, type ViewUpdate, keymap, placeholder, lineNumbers } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import { inlineImage } from "../../../../shared/notebook-media";
import { notebookJson } from "../notebook/notebook-request";
import { wikiContext, wikiReplacement } from "../notebook/note-wiki";
import { pairEmphasis, continueList, indentMarkdown } from "./live-markdown-input";
import { noteFragmentId } from "../../../../shared/notebook-links";
import { anchorPosition, tagLinks, expandReference, referenceAt, liveMarkdown } from "./live-decorations";
import { lineNumberAlignment } from "./line-number-alignment";
import { NoteFindReplace } from "./find-replace";
import { formatLiveMarkdown } from "./live-markdown-format";
import type { NoteCaret } from "../notebook/preview-caret";

export default function LiveMarkdownEditor(p: {
  body: string;
  report: (message: string) => void;
  search?: (q: string, limit?: number) => Promise<{ notes: { title: string }[] }>;
  caret?: NoteCaret;
  paper?: HTMLElement;
  publishing?: boolean;
  notebook?: NotebookSearch;
  openTag?: (label: string) => void;
  openWiki?: (title: string) => void;
  plainText?: boolean;
  registerDemo?: RegisterDemo;
  localFile?: boolean;
  numbered?: boolean;
  label?: string;
  id?: string;
  lang?: string;
  dir?: string;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  autofocus?: boolean;
  upload?: (file: File) => Promise<{url: string; image: boolean}>;
  discardUpload?: (url: string) => Promise<void>;
  change: (text: string) => void;
  ready: (
    editor?: MarkdownControls,
    root?: HTMLElement,
    view?: EditorView,
  ) => void;
}) {
  const [mounted,setMounted] = createSignal(false);
  let refreshSlash: ((update: ViewUpdate) => void) | undefined;
  let root!: HTMLDivElement, view!: EditorView;
  let openFind!: (replace: boolean) => void;
  let picker!: HTMLInputElement;
  const uploads = new Set<{from: number; to: number}>();
  async function attach(files: File[], from: number, to = from) {
    if (p.disabled) return;
    const upload = p.upload;
    if (!upload) {
      p.report("This field accepts Markdown text.");
      return;
    }
    const target = {from, to};
    uploads.add(target);
    const failures: string[] = [];
    try {
      for (const file of files) {
        if (!root.isConnected) break;
        try {
          p.report("Uploading " + file.name + "…");
          const result = await upload(file);
          if (!root.isConnected || p.disabled) {
            await p.discardUpload?.(result.url);
            break;
          }
          const label = file.name.replace(/[\\[\]*_`|<>~]/g, char => "\\" + char);
          const insert = (result.image ? "!" : "") + "[" + label + "](" + result.url + ")\n";
          const selection = view.state.selection.main;
          const move = selection.from === target.from && selection.to === target.to;
          const end = target.from + insert.length;
          const transaction = view.state.update({changes: {from: target.from, to: target.to, insert},
            ...(move && {selection: {anchor: end}}), userEvent: "input.attachment"});
          if (!transaction.docChanged) {
            await p.discardUpload?.(result.url);
            throw Error("The attachment could not be inserted in this field.");
          }
          view.dispatch(transaction);
          target.from = target.to = end;
        } catch (error) {
          failures.push(file.name + " — " + (error instanceof Error ? error.message : "Upload failed."));
        }
      }
      if (root.isConnected && !p.disabled) p.report(failures.join(" ") || "Attachment inserted.");
    } finally { uploads.delete(target); }
  }
  async function toolbar(command: string, value?: string) {
    if (p.disabled) return;
    if (command === "uploadImage" || command === "uploadFile") {
      if (p.registerDemo) return p.report("File uploads are unavailable in the demo. Try a Markdown image or file link.");
      picker.accept = command === "uploadImage" ? "image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp" : "";
      picker.click();
      return;
    }
    if (command === "find") return openFind(false);
    if (command !== "paste" && command !== "copy")
      return formatLiveMarkdown(view, command, value);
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
          if (images.length) {
            if (root.isConnected && doc === view.state.doc && selection.eq(view.state.selection)) await attach(images, from, to);
            return;
          }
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
    const editable = new Compartment();
    const editing = () => [
      EditorState.readOnly.of(!!p.disabled), EditorView.editable.of(!p.disabled),
      EditorView.contentAttributes.of({"aria-disabled": String(!!p.disabled)}),
    ];
    view = new EditorView({
      parent: root,
      state: EditorState.create({
        doc: initial,
        selection: { anchor },
        extensions: [
          history(),
          editable.of(editing()),
          EditorState.transactionFilter.of(tr => {
            if (!tr.docChanged || tr.annotation(Transaction.remote)) return tr;
            if (p.disabled) return [];
            if (p.maxLength && tr.newDoc.length > p.maxLength && tr.newDoc.length > tr.startState.doc.length) {
              queueMicrotask(() => p.report("Limit: " + p.maxLength + " characters."));
              return [];
            }
            return tr;
          }),
          EditorView.domEventHandlers({
            mousedown(event) {
              if (!(event.metaKey || event.ctrlKey) || !(event.target instanceof Element) ||
                  !event.target.closest("a.notebook-live-link")) return false;
              event.preventDefault();
              return true;
            },
            click(event, editor) {
              const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>("a.notebook-live-link");
              if (!link) return false;
              event.preventDefault();
              if (!(event.metaKey || event.ctrlKey)) return true;
              const href = link.getAttribute("href") || "";
              if (link.dataset.notebookTag && p.openTag) p.openTag(link.dataset.notebookTag);
              else if (link.dataset.notebookWiki && p.openWiki) p.openWiki(link.dataset.notebookWiki);
              else if (href.startsWith("#")) {
                const at = anchorPosition(editor.state, noteFragmentId(href));
                if (at !== undefined) editor.dispatch({selection:{anchor:at}, effects:EditorView.scrollIntoView(at,{y:"center"})});
              } else window.open(link.href, "_blank", "noopener");
              return true;
            },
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
          p.numbered ? [lineNumberAlignment, lineNumbers({
            domEventHandlers: {
              mousedown(view, line, event) {
                if (!(event instanceof MouseEvent) || event.button !== 0)
                  return false;
                const label = event.target instanceof Element && event.target.closest<HTMLElement>("[data-note-line]");
                const head = label ? view.state.doc.line(Number(label.dataset.noteLine)).from : line.from;
                const anchor = event.shiftKey
                  ? view.state.selection.main.anchor
                  : head;
                view.dispatch({
                  selection: { anchor, head },
                  userEvent: "select.pointer",
                });
                view.focus();
                return true;
              },
            },
          })] : [],
          EditorView.lineWrapping,
          EditorView.perLineTextDirection.of(true),
          EditorView.contentAttributes.of({
            "aria-label": p.label || "Live Markdown note",
            ...(p.id && {id: p.id}),
            ...(p.lang && {lang: p.lang}),
            ...(p.dir && {dir: p.dir}),
            "aria-multiline": "true",
            ...(p.placeholder && {"aria-placeholder": p.placeholder}),
            role: "textbox",
          }),
          placeholder(p.publishing ? () => {
            const hint = document.createElement("span");
            hint.dataset.placeholder = p.placeholder || "";
            return hint;
          } : "Write your note…"),
          tagLinks.of(!!p.openWiki),
          p.plainText ? [] : liveMarkdown,
          p.localFile ? [] : expandReference.of(expand),
          p.plainText ? [] : pairEmphasis,
          p.search ? autocompletion({
            override: [
              async (context) => {
                const text = context.state.doc.toString();
                const wiki = wikiContext(text, context.pos);
                if (!wiki || !p.search) return null;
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
          }) : [],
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
            ...(p.plainText ? [] : [
              { key: "Enter", run: continueList },
              {
                key: "Tab",
                run: (view: EditorView) => indentMarkdown(view, false),
                shift: (view: EditorView) => indentMarkdown(view, true),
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
                  formatLiveMarkdown(view, command);
                  return true;
                },
              })),
            ]),
            ...historyKeymap,
            ...defaultKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged || update.selectionSet) refreshSlash?.(update);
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
            if (p.localFile || p.plainText || !update.transactions.some(tr => tr.isUserEvent("input.type") ||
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
    setMounted(true);
    p.ready({
      format: toolbar,
      scrollToLine(line, yMargin) {
        if (line < 1 || line > view.state.doc.lines) return;
        // Let CodeMirror resolve estimated offscreen heights before scrolling.
        const pos = view.state.doc.line(line).from;
        view.dispatch({effects: EditorView.scrollIntoView(pos, {y: "start", yMargin})});
      },
    }, root, view);
    if (p.autofocus ?? !p.publishing) view.focus();
    createEffect(on(() => p.disabled, () => view.dispatch({effects: editable.reconfigure(editing())}), {defer: true}));
    if (caret)
      view.requestMeasure({
        read: (v) => v.coordsAtPos(anchor)?.top,
        write: (top) => {
          if (top != null && p.paper) p.paper.scrollTop += top - caret.top;
        },
      });
    createEffect(() => {
      const next = p.body;
      if (view.state.doc.sliceString(0, undefined, separator) !== next) {
        const doc = view.state.doc.toString();
        const tidy = p.plainText ? [] : noteFootnoteChanges(doc);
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
      <Show when={mounted() && p.search}>
        {search => <SlashMenu registerDemo={p.registerDemo} view={() => view} register={fn => refreshSlash = fn} format={toolbar} search={search()} />}
      </Show>
      <NoteFindReplace
        notebook={p.notebook}
        view={() => view}
        body={p.body}
        register={(open) => {
          openFind = open;
        }}
      />
    </>
  );
}
