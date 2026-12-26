import { For, type JSX } from "solid-js";

export function WordSelector<T>(p: {
  items: readonly T[];
  references?: boolean;
  selected: T;
  select: (item: T) => void;
  label?: (item: T) => string;
  children: (item: T) => JSX.Element;
}) {
  return <div class="d-flex flex-wrap gap-2 mb-2" classList={{ "study-word-selector": !p.references }} dir={p.references ? "ltr" : "rtl"} lang={p.references ? "en" : "ar"}>
    <For each={p.items}>{item =>
      <button type="button" class="btn"
        classList={{ "btn-sm": p.references, "btn-primary": p.selected === item, "btn-outline-secondary": p.selected !== item }}
        aria-pressed={p.selected === item} aria-label={p.label?.(item)}
        onClick={() => p.select(item)}>
        {p.children(item)}
      </button>
    }</For>
  </div>;
}
