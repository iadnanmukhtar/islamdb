import { EditorView } from "@codemirror/view";
import { shortcuts } from "../community/share-formatting";

// Complete the pair as it is typed and let the author type through the closer.
export const pairEmphasis = EditorView.inputHandler.of(
  (view, from, to, char) => {
    if (view.composing || !["*", "_", "`"].includes(char)) return false;
    const doc = view.state.doc,
      selected = doc.sliceString(from, to);
    const before = doc.sliceString(doc.lineAt(from).from, from);
    if ((before.match(/\\+$/)?.[0].length ?? 0) % 2) return false;
    const after = doc.sliceString(to, to + 1);
    const doubling = before.endsWith(char) && /^(?:|.*\s)[*_`]$/.test(before);
    if (!selected && after === char && !doubling) {
      view.dispatch({ selection: { anchor: to + 1 } });
      return true;
    }
    if (
      !selected &&
      !doubling &&
      (/\S/.test(after) || /[\p{L}\p{N}]$/u.test(before))
    )
      return false;
    view.dispatch({
      changes: { from, to, insert: char + selected + char },
      selection: { anchor: from + 1, head: to + 1 },
      userEvent: "input.type",
    });
    return true;
  },
);

export function continueList(view: EditorView) {
  const { from, to } = view.state.selection.main;
  const edit = shortcuts.continueLine(view.state.doc.toString(), from, to);
  if (!edit) return false;
  view.dispatch({
    changes: { from: edit.start, to: edit.end, insert: edit.text },
    selection: { anchor: edit.selectStart },
    userEvent: "input.type",
  });
  return true;
}

export function indentList(view: EditorView, outdent: boolean) {
  const { from, to } = view.state.selection.main;
  const edit = shortcuts.indentLines(
    view.state.doc.toString(),
    from,
    to,
    outdent,
  );
  if (!edit) return false;
  view.dispatch({
    changes: { from: edit.start, to: edit.end, insert: edit.text },
    selection: { anchor: edit.selectStart, head: edit.selectEnd },
    userEvent: "input.indent",
  });
  return true;
}
