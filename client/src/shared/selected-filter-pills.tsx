import { For, Show } from "solid-js";

export function SelectedFilterPills<T>(p: {
  items: T[];
  label: (item: T) => string;
  remove: (item: T) => void;
  clear: () => void;
}) {
  return <div class="command-search-pills">
    <For each={p.items}>{item => (
      <button class="ux-pill ux-pill-removable" aria-label={"Remove " + p.label(item) + " filter"}
        onClick={() => p.remove(item)}>{p.label(item)}</button>
    )}</For>
    <Show when={p.items.length}>
      <button class="ux-text-action" onClick={p.clear}>Clear all</button>
    </Show>
  </div>;
}
