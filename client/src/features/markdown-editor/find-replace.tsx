import {
  Show,
  batch,
  createUniqueId,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from "solid-js";
import { EditorView } from "@codemirror/view";
import { DialogHeading } from "../../shared/dialog-heading";
import { ViewTabs } from "../../shared/view-tabs";
import { IconButton } from "../../shared/icon-button";
import type { Row } from "../../shared/data";
import { searchBodies, replaceHits, type NotebookSearch } from "../notebook/note-search";
import { FindResults } from "./find-results";

export function NoteFindReplace(p: {
  view: () => EditorView;
  body: string;
  notebook?: NotebookSearch;
  register: (open: (replace: boolean) => void) => void;
}) {
  let dialog!: HTMLDialogElement, find!: HTMLInputElement, replacement!: HTMLInputElement;
  const prefix = "note-search-" + createUniqueId();
  const [mode, setMode] = createSignal<"find" | "replace">("find");
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [value, setValue] = createSignal("");
  const [caseSensitive, setCaseSensitive] = createSignal(false);
  const [position, setPosition] = createSignal(0);
  const [message, setMessage] = createSignal("");
  const [global, setGlobal] = createSignal(false);
  const [notes, setNotes] = createSignal<Row[]>([]);
  const [saving, setSaving] = createSignal(false);
  const [loadStatus, setLoadStatus] = createSignal("");
  let request = 0;
  onCleanup(() => {
    ++request;
  });
  async function scope(all: boolean) {
    const id = ++request;
    setPosition(0);
    setNotes([]);
    setGlobal(all);
    setMessage("");
    setLoadStatus(all ? "Loading notes…" : "");
    if (!all) return;
    try {
      const loaded = await p.notebook!.load();
      if (id === request) {
        setNotes(loaded);
        setLoadStatus("");
      }
    } catch (error) {
      if (id === request) setLoadStatus((error as Error).message);
    }
  }
  const results = createMemo(() =>
    searchBodies(
      global() ? notes() : [{ markdown: p.body.replace(/\r\n?/g, "\n") }],
      open() ? query() : "",
      caseSensitive(),
      global(),
    ),
  );
  const total = () => results().total;
  const index = createMemo(() => {
    if (global()) return position() < total() ? position() : 0;
    return Math.max(0, results().groups[0]?.hits.findIndex((m) => m.from >= position()) ?? 0);
  });
  const selected = createMemo(() => {
    const group = results().groups.find((g) => g.start + g.hits.length > index());
    if (!group) return;
    const hit = group.hits[index() - group.start];
    // CodeMirror counts CRLF as a single character.
    const from = global() ? group.body.slice(0, hit.from).replace(/\r\n/g, "\n").length : hit.from;
    return { group, from, to: from + hit.to - hit.from };
  });
  createEffect(() => {
    const match = selected();
    if (!match || (global() && match.group.note.source_key !== p.notebook?.current)) return;
    let active = true;
    // A server refresh can also update the note during a CodeMirror transaction.
    queueMicrotask(() => {
      if (active && dialog.open && match.to <= p.view().state.doc.length)
        p.view().dispatch({
          selection: { anchor: match.from, head: match.to },
          effects: EditorView.scrollIntoView(match.from, { y: "nearest" }),
        });
    });
    onCleanup(() => {
      active = false;
    });
  });
  function select(i: number) {
    setPosition(global() ? i : results().groups[0].hits[i].from);
    setMessage("");
  }
  function move(step: number) {
    if (total()) select((index() + step + total()) % total());
  }
  async function jump() {
    const match = selected();
    if (!match || saving()) return;
    const other = global() && match.group.note.source_key !== p.notebook?.current;
    if (!other) return dialog.close();
    setSaving(true);
    try {
      await p.notebook!.jump(match.group.note, match.from, match.to);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const summary = () =>
    total() +
    (total() === 1 ? " match in " : " matches in ") +
    results().groups.length +
    (results().groups.length === 1 ? " note" : " notes");
  async function replaceAcrossNotes(all: boolean) {
    const current = selected()!.group;
    const i = index();
    const label = summary();
    if (all && !confirm("Replace " + label + "? This cannot be undone across notes.")) return;
    const changes = (all ? results().groups : [current])
      .map((g) => replaceHits(g, value(), all ? undefined : i - g.start))
      .filter((c) => c.markdown !== c.note.markdown);
    if (!changes.length) {
      move(1);
      return;
    }
    setSaving(true);
    try {
      const updated = await p.notebook!.save(changes);
      const byKey = new Map(updated.map((n) => [n.source_key, n]));
      batch(() => {
        setNotes((rows) => rows.map((n) => byKey.get(n.source_key) || n));
        // Continue beyond the inserted text even if it contains the query.
        let nextPosition = 0;
        if (!all) {
          const next = results().groups.find((g) => g.note.source_key === current.note.source_key);
          nextPosition = current.start;
          if (next) {
            const after = current.hits[i - current.start].from + value().length;
            const hit = next.hits.findIndex((h) => h.from >= after);
            nextPosition += hit < 0 ? next.hits.length : hit;
          }
        }
        setPosition(nextPosition);
        setMessage(all ? "Replaced " + label + "." : "");
      });
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setSaving(false);
    }
  }
  function replace(all: boolean) {
    if (!total() || saving() || p.view().state.readOnly) return;
    if (global()) return void replaceAcrossNotes(all);
    const found = results().groups[0].hits;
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
        all ? `Replaced ${targets.length} ${targets.length === 1 ? "match" : "matches"}.` : "",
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
      setMode(replaceFocus || !p.notebook ? "replace" : "find");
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
      onCancel={(e) => {
        e.stopPropagation();
        if (saving()) e.preventDefault();
      }}
      onClose={() => {
        setOpen(false);
        void scope(false);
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
        onClose={() => !saving() && dialog.close()}
      >
        Find and replace
      </DialogHeading>
      <div inert={saving() || undefined} class="notebook-search-content">
        <Show when={p.notebook}>
          <ViewTabs
            id={prefix + "-tabs"}
            prefix={prefix}
            label="Search mode"
            labels={{ find: "Find", replace: "Replace" }}
            selected={mode()}
            onSelect={setMode}
          />
        </Show>
        <div
          class="notebook-find-fields"
          role={p.notebook ? "tabpanel" : undefined}
          id={prefix + "-view-" + mode()}
          aria-labelledby={p.notebook ? prefix + "-tab-" + mode() : undefined}
        >
          <label>
            Find
            <input
              ref={find}
              class="form-control"
              type="text"
              dir="auto"
              value={query()}
              onInput={(e) => {
                if (global()) setPosition(0);
                setMessage("");
                setQuery(e.currentTarget.value);
              }}
            />
          </label>
          <div class="notebook-find-navigation">
            <IconButton
              label="Previous match"
              icon="chevron-up"
              disabled={saving() || !total()}
              onClick={() => move(-1)}
            />
            <IconButton
              label="Next match"
              icon="chevron-down"
              disabled={saving() || !total()}
              onClick={() => move(1)}
            />
          </div>
          <Show when={mode() === "replace"}>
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
          </Show>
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
          <Show when={p.notebook}>
            <label class="notebook-find-case notebook-find-all">
              <input
                type="checkbox"
                checked={global()}
                onChange={(e) => void scope(e.currentTarget.checked)}
              />
              All notes
            </label>
          </Show>
          <span class="notebook-find-status" role="status">
            {loadStatus() ||
              message() ||
              (!query()
                ? ""
                : total()
                  ? index() + 1 + " of " + (global() ? summary() : total())
                  : "No matches")}
          </span>
        </div>
        <Show when={global() && total() > 0}>
          <FindResults groups={results().groups} index={index()} select={select} />
        </Show>
        <footer>
          <Show
            when={mode() === "replace"}
            fallback={
              <button
                type="button"
                class="ux-primary-action"
                disabled={saving() || !total()}
                onClick={jump}
              >
                Find
              </button>
            }
          >
            <button
              type="button"
              class="ux-secondary-action"
              disabled={saving() || !total()}
              onClick={() => replace(true)}
            >
              Replace all{global() && total() > 0 ? " (" + total() + ")" : ""}
            </button>
            <button
              type="button"
              class="ux-primary-action"
              disabled={saving() || !total()}
              onClick={() => replace(false)}
            >
              Replace
            </button>
          </Show>
        </footer>
      </div>
    </dialog>
  );
}
