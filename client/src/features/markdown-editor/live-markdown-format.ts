import type { EditorView } from "@codemirror/view";
import { plainMarkdownLine, safeLink } from "./markdown-tokens";
import { wrapSelection, insertParallelText, footnoteInsertion } from "./markdown-shortcuts";

const markers: Record<string, string> = {
  bold: "**",
  italic: "_",
  propheticSpeech: "*",
  underline: "__",
  strikeThrough: "~~",
  highlight: "==",
  subscript: "~",
  superscript: "^",
};

export function formatLiveMarkdown(view: EditorView, command: string, value?: string) {
  const doc = view.state.doc,
    source = doc.toString();
  const { from, to } = view.state.selection.main;
  const selected = source.slice(from, to);
  let start = from,
    end = to,
    text = selected,
    anchor = from,
    head: number | undefined;
  const marker = markers[command];
  if (marker || command === "parallel") {
    const edit = marker
      ? wrapSelection(source, from, to, marker)
      : insertParallelText(source, from);
    if (edit) {
      ({ start, end, text, selectStart: anchor, selectEnd: head } = edit);
    } else if (from === to) {
      text = marker + "text" + marker;
      anchor += marker.length;
      head = anchor + 4;
    } else return;
  } else if (command === "inlineFootnote" || command === "sourceLink") {
    const link = command === "sourceLink";
    text = link ? "[" + selected + "](https://)" : "^[" + selected + "]";
    anchor = from + (link ? selected.length + 3 : 2);
    head = from + text.length - 1;
  } else if (command === "link") {
    const href = window.prompt("Link URL", "https://");
    if (!href || !safeLink(href)) return;
    text =
      "[" +
      (selected || "link") +
      "](" +
      href.replace(/\(/g, "%28").replace(/\)/g, "%29") +
      ")";
  } else if (command === "wiki") {
    text = "[[" + (selected || "Note title") + "]]";
    anchor += 2;
    head = from + text.length - 2;
  } else if (command === "footnote") {
    const edit = footnoteInsertion(source, to, true);
    view.dispatch({
      changes: [
        { from: to, insert: edit.ref },
        { from: edit.at, insert: edit.definition },
      ],
      selection: { anchor: edit.selectStart, head: edit.selectEnd },
    });
    view.focus();
    return;
  } else if (command === "divider") {
    text = "\n\n---\n\n";
  } else {
    start = doc.lineAt(from).from;
    end = doc.lineAt(to > from && source[to - 1] === "\n" ? to - 1 : to).to;
    const lines = source.slice(start, end).split("\n");
    if (command === "center")
      text = "<center>\n" + lines.join("\n") + "\n</center>";
    else
      text = lines
        .map((line, i) => {
          switch (command) {
            case "style":
              return (
                (value === "subtext"
                  ? "-# "
                  : "#".repeat(Number(value)) + (Number(value) ? " " : "")) +
                line.replace(/^(?:#{1,6}|-#) +/, "")
              );
            case "formatBlock":
              return "> " + line;
            case "insertOrderedList":
              return i + 1 + ". " + line;
            case "insertUnorderedList":
              return "- " + line;
            case "removeFormat":
              return plainMarkdownLine(line);
            default:
              return line;
          }
        })
        .join("\n");
    anchor = start;
  }
  view.dispatch({
    changes: { from: start, to: end, insert: text },
    selection: { anchor, head: head ?? start + text.length },
  });
  view.focus();
}
