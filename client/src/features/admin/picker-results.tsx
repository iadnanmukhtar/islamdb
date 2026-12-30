import {
  createEffect,
  createSignal,
  For,
  onCleanup,
  Show,
  type JSX,
} from "solid-js";
import type { SuggestionPage } from "../../../../shared/suggestion-page";
import { json, type Row } from "../../shared/data";

export function PickerResults(p: {
  path: string;
  disabled?: boolean;
  empty?: string;
  navigate?: (event: KeyboardEvent) => void;
  children: (row: Row) => JSX.Element;
}) {
  const [items, setItems] = createSignal<Row[]>([]);
  const [page, setPage] = createSignal<SuggestionPage<Row>>();
  const [busy, setBusy] = createSignal(false);
  const [failed, setFailed] = createSignal(false);
  let generation = 0;
  async function load(path: string, offset: number, version: number) {
    setBusy(true);
    setFailed(false);
    try {
      const result = await json(path + "&offset=" + offset);
      if (version !== generation) return;
      // Older API instances return a single array without a continuation.
      const data: SuggestionPage<Row> = Array.isArray(result)
        ? { items: result, next: null, more: 0 }
        : result;
      setItems((previous) => {
        const unique = new Map(
          previous.map((row) => [row.id ?? row.arabic, row]),
        );
        for (const row of data.items) {
          const key = row.id ?? row.arabic;
          if (!unique.has(key)) unique.set(key, row);
        }
        return [...unique.values()];
      });
      setPage(data);
    } catch {
      if (version === generation) setFailed(true);
    } finally {
      if (version === generation) setBusy(false);
    }
  }
  async function more(
    event: MouseEvent & { currentTarget: HTMLButtonElement },
  ) {
    const previous = event.currentTarget.parentElement?.previousElementSibling;
    const version = generation;
    await load(p.path, page()?.next ?? 0, version);
    if (version !== generation || failed() || event.detail !== 0) return;
    const firstNew = previous?.nextElementSibling;
    if (firstNew instanceof HTMLButtonElement) firstNew.focus();
  }
  createEffect(() => {
    const path = p.path;
    const version = ++generation;
    setItems([]);
    setPage(undefined);
    setFailed(false);
    setBusy(false);
    if (!path) return;
    const timer = setTimeout(() => void load(path, 0, version), 180);
    onCleanup(() => {
      generation++;
      clearTimeout(timer);
    });
  });
  return (
    <>
      <For each={items()}>{p.children}</For>
      <Show when={page() && !items().length && p.empty}>
        <small>{p.empty}</small>
      </Show>
      <Show when={failed() || page()?.next != null}>
        <div class="picker-more">
          <small role="status">
            {failed() ? "Search unavailable." : items().length + " shown"}
          </small>
          <button
            type="button"
            class="ux-secondary-action"
            disabled={busy() || p.disabled}
            onKeyDown={p.navigate}
            onClick={more}
          >
            {busy()
              ? "Loading…"
              : failed()
                ? "Retry"
                : "Load " + page()?.more + " more ↓"}
          </button>
        </div>
      </Show>
    </>
  );
}
