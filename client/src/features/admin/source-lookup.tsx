import {
  createEffect,
  createResource,
  createSignal,
  For,
  onCleanup,
  Show,
} from "solid-js";
import { json, type Row } from "../../shared/data";

export function SourceLookup(p: {
  type: string;
  query: string;
  select: (row: Row) => void;
}) {
  const [term, setTerm] = createSignal("");
  createEffect(() => {
    const q = p.query.trim();
    setTerm("");
    if (!q) return;
    const timer = setTimeout(() => setTerm(q), 200);
    onCleanup(() => clearTimeout(timer));
  });
  const [rows] = createResource(
    () =>
      term() &&
      "/admin/content/suggestions/" +
        p.type +
        "?q=" +
        encodeURIComponent(term()),
    async (path) => json(path).catch(() => []) as Promise<Row[]>,
  );
  return (
    <Show when={term() && !rows.loading}>
      <For each={rows()}>
        {(r) => (
          <button
            class="hadith-picker-result"
            type="button"
            onClick={() => p.select(r)}
          >
            {r.arabic} · {r.display || r.english}
          </button>
        )}
      </For>
    </Show>
  );
}
