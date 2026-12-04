import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from "solid-js";
import { EditorView } from "@codemirror/view";
import { DialogHeading } from "../../shared/dialog-heading";
import { IconButton } from "../../shared/icon-button";

type Match = { from: number; to: number };

export function NoteFindReplace(p: {
  view: () => EditorView;
  body: string;
  register: (open: (replace: boolean) => void) => void;
}) {
  let dialog!: HTMLDialogElement,
    find!: HTMLInputElement,
    replacement!: HTMLInputElement;
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [value, setValue] = createSignal("");
  const [caseSensitive, setCaseSensitive] = createSignal(false);
  const [position, setPosition] = createSignal(0);
  const [message, setMessage] = createSignal("");
  const matches = createMemo(() => {
    const result: Match[] = [];
    if (!open() || !query()) return result;
    // Match literal Markdown, retaining UTF-16 offsets even for case-insensitive searches.
    const escaped = query().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, caseSensitive() ? "gu" : "giu");
    const source = p.body.replace(/\r\n?/g, "\n");
    for (const m of source.matchAll(re))
      result.push({ from: m.index, to: m.index + m[0].length });
    return result;
  });
  const index = createMemo(() =>
    Math.max(
      0,
      matches().findIndex((m) => m.from >= position()),
    ),
  );
  createEffect(() => {
    const match = matches()[index()];
    if (!match) return;
    let active = true;
    // A server refresh can also update the note during a CodeMirror transaction.
    queueMicrotask(() => {
      if (active && dialog.open)
        p.view().dispatch({
          selection: { anchor: match.from, head: match.to },
          effects: EditorView.scrollIntoView(match.from, { y: "nearest" }),
        });
    });
    onCleanup(() => {
      active = false;
    });
  });
  function move(step: number) {
    const all = matches();
    if (all.length)
      setPosition(all[(index() + step + all.length) % all.length].from);
    setMessage("");
  }
  function replace(all: boolean) {
    const found = matches();
    if (!found.length || p.view().state.readOnly) return;
    const targets = all ? found : [found[index()]];
    const insert = value();
    batch(() => {
      const view = p.view();
      const transaction = view.state.update({
        changes: targets.map((m) => ({ ...m, insert })),
        userEvent: "input.replace",
      });
      if (!transaction.docChanged) {
        setMessage("Replacement could not be applied.");
        return;
      }
      view.dispatch(transaction);
      setPosition(all ? 0 : targets[0].from + insert.length);
      setMessage(
        all
          ? `Replaced ${targets.length} ${targets.length === 1 ? "match" : "matches"}.`
          : "",
      );
    });
  }
  p.register((replaceFocus) => {
    const view = p.view(),
      selection = view.state.selection.main;
    const text = view.state.sliceDoc(selection.from, selection.to);
    batch(() => {
      if (text && !text.includes("\n")) setQuery(text);
      setMessage("");
      setPosition(selection.from);
      setOpen(true);
    });
    dialog.showModal();
    const field = replaceFocus && query() ? replacement : find;
    field.focus();
    field.select();
  });
  return (
    <dialog
      ref={dialog}
      class="ui-dialog notebook-find-dialog"
      aria-label="Find and replace"
      onCancel={(e) => e.stopPropagation()}
      onClose={() => {
        setOpen(false);
        p.view().focus();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === find && !e.isComposing) {
          e.preventDefault();
          move(e.shiftKey ? -1 : 1);
        }
        if (e.key === "Enter" && e.target === replacement && !e.isComposing) {
          e.preventDefault();
          replace(false);
        }
      }}
    >
      <DialogHeading
        closeLabel="Close find and replace"
        onClose={() => dialog.close()}
      >
        Find and replace
      </DialogHeading>
      <div class="notebook-find-fields">
        <label>
          Find
          <input
            ref={find}
            class="form-control"
            type="text"
            dir="auto"
            value={query()}
            onInput={(e) => {
              setMessage("");
              setQuery(e.currentTarget.value);
            }}
          />
        </label>
        <div class="notebook-find-navigation">
          <IconButton
            label="Previous match"
            icon="chevron-up"
            disabled={!matches().length}
            onClick={() => move(-1)}
          />
          <IconButton
            label="Next match"
            icon="chevron-down"
            disabled={!matches().length}
            onClick={() => move(1)}
          />
        </div>
        <label class="notebook-find-replacement">
          Replace with
          <input
            ref={replacement}
            class="form-control"
            type="text"
            dir="auto"
            value={value()}
            onInput={(e) => {
              setMessage("");
              setValue(e.currentTarget.value);
            }}
          />
        </label>
        <label class="notebook-find-case">
          <input
            type="checkbox"
            checked={caseSensitive()}
            onChange={(e) => {
              setMessage("");
              setCaseSensitive(e.currentTarget.checked);
            }}
          />{" "}
          Match case
        </label>
        <span class="notebook-find-status" role="status">
          {message() ||
            (!query()
              ? ""
              : matches().length
                ? `${index() + 1} of ${matches().length}`
                : "No matches")}
        </span>
      </div>
      <footer>
        <button
          type="button"
          class="ux-secondary-action"
          disabled={!matches().length}
          onClick={() => replace(true)}
        >
          Replace all
        </button>
        <button
          type="button"
          class="ux-primary-action"
          disabled={!matches().length}
          onClick={() => replace(false)}
        >
          Replace
        </button>
      </footer>
    </dialog>
  );
}
