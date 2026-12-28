import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { matchingNoteTitles } from "../../../../shared/notebook-links";
import type { Row } from "../../shared/data";
import { notebookJson as json } from "./notebook-request";

export function LinkedNotes(p: {
  source: Row;
  notes: Row[];
  editingLinks: boolean;
  locked: boolean;
  open: (note: Row) => void;
  report: (message: string) => void;
}) {
  const [related, setRelated] = createSignal<Row[]>([]);
  const [query, setQuery] = createSignal<string>();
  const [revision, refresh] = createSignal(0),
    [busy, setBusy] = createSignal(false);
  const source = createMemo(() => p.source.source_key);
  createEffect(() => {
    const key = source();
    revision();
    let active = true;
    setRelated([]);
    json("/notebook/associated?source=" + encodeURIComponent(key))
      .then((r) => {
        if (active) setRelated(r.notes || []);
      })
      .catch(() => {});
    onCleanup(() => {
      active = false;
    });
  });
  const choices = createMemo(() => {
    const text = query();
    if (!p.editingLinks || text === undefined) return [];
    return matchingNoteTitles(p.notes.filter(n => n.version && n.source_key !== source()), text);
  });
  async function link(entry: Row) {
    if (busy()) return;
    const { source_key, source_title, source_url } = p.source;
    setBusy(true);
    try {
      const r = await json(
        "/notebook?source=" + encodeURIComponent(entry.source_key),
      );
      if (!r.note) throw Error("This note could not be found.");
      if (source_key !== source()) return;
      const attachments = [
        ...(r.note.attachments || []).filter(
          (n: Row) => n.source_key !== source_key,
        ),
        { source_key, source_title, source_url },
      ];
      await json("/notebook", "PUT", {
        ...r.note,
        attachment_edit: true,
        attachments,
      });
      if (source_key === source()) {
        setQuery(undefined);
        refresh((n) => n + 1);
      }
    } catch (e) {
      p.report((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div class="notebook-related">
      <Show when={related().length}>
        <strong>Notes linked to this item</strong>
        <For each={related()}>
          {(n) => (
            <button class="ux-secondary-action" onClick={() => p.open(n)}>
              {n.title || n.source_title}
            </button>
          )}
        </For>
      </Show>
      <Show when={p.editingLinks && !p.locked}>
        <label>
          Link an existing note to this item
          <input
            class="form-control"
            value={query() || ""}
            placeholder="Search notes by title"
            maxlength="500"
            onFocus={() => setQuery(query() || "")}
            onInput={(e) => setQuery(e.currentTarget.value)}
          />
        </label>
        <For each={choices()}>
          {(n) => (
            <button
              class="ux-secondary-action"
              disabled={busy()}
              onClick={() => void link(n)}
            >
              Link “{n.title}”
            </button>
          )}
        </For>
      </Show>
    </div>
  );
}
