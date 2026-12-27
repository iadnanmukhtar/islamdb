import Dexie from "dexie";
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { IconButton } from "../../shared/icon-button";
import type { Row } from "../../shared/data";
import { versionsOf } from "./note-history";
import "./note-history.css";

export function NoteHistoryPanel(p: {
  note: Row; owner: string; close: () => void; recover: (version: Row) => void;
}) {
  const [versions, setVersions] = createSignal<Row[]>([]);
  const [compare, setCompare] = createSignal<number>();
  const key = createMemo(() => p.note.source_key);
  createEffect(() => {
    const owner = p.owner, source = key();
    setVersions([]);
    setCompare(undefined);
    const sub = Dexie.liveQuery(() => versionsOf(owner, source).reverse().toArray())
      .subscribe(rows => setVersions(rows));
    onCleanup(() => sub.unsubscribe());
  });
  const text = (note: Row) => [note.title, note.markdown, note.tags?.join(" ")].filter(Boolean).join("\n\n");
  return <section class="notebook-history" aria-label="Version history">
    <header>Version history<IconButton label="Close version history" icon="x-lg" onClick={p.close} /></header>
    <p>Recent versions on this device. Recovering a copy keeps your current note intact.</p>
    <For each={versions()} fallback={<p>No earlier versions on this device.</p>}>{(version, i) =>
      <details open={i() === 0}>
        <summary class="ui-disclosure-summary">{new Date(version.time).toLocaleString()}{version.concurrent ? " · Concurrent edit" : ""}</summary>
        <pre dir="auto">{text(version)}</pre>
        <Show when={compare() === version.id}>
          <strong>Current note</strong>
          <pre dir="auto">{text(p.note)}</pre>
        </Show>
        <footer>
          <button class="ux-secondary-action" onClick={() => setCompare(id => id === version.id ? undefined : version.id)}>
            {compare() === version.id ? "Hide current" : "Compare with current"}
          </button>
          <button class="ux-primary-action" onClick={() => p.recover(version)}>Recover as copy</button>
        </footer>
      </details>
    }</For>
  </section>;
}
