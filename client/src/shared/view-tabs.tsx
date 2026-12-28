import { createEffect, createMemo, For, type JSX, on } from "solid-js";

export function ViewTabs<Key extends string>(p: {
  id: string;
  prefix: string;
  label: string;
  labels: Record<Key, JSX.Element>;
  selected: Key;
} & (
  | { href: (key: Key) => string; onSelect?: never }
  | { href?: never; onSelect: (key: Key) => void }
)) {
  const keys = createMemo(() => Object.keys(p.labels) as Key[]);
  // Route navigation may briefly detach the tablist while its data loads.
  // Restore keyboard focus only if the user hasn't moved it elsewhere.
  let pending: HTMLElement | undefined;
  if (p.href) createEffect(on(() => p.selected, () => {
    if (pending?.isConnected && document.activeElement === document.body)
      pending.focus({ preventScroll: true });
    pending = undefined;
  }));
  return <ul class="nav ux-view-selector ux-view-selector-tabs book-contents-tabs mb-3" id={p.id} role="tablist" aria-label={p.label}
    on:keydown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const options = keys();
      const index = options.indexOf(p.selected);
      const targets: Record<string, number> = {
        ArrowRight: (index + 1) % options.length,
        ArrowLeft: (index + options.length - 1) % options.length,
        Home: 0,
        End: options.length - 1,
      };
      const target = p.href && event.key === " " ? index : targets[event.key];
      if (target === undefined) return;
      event.preventDefault();
      const tab = event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[target];
      tab.focus();
      if (p.href) {
        if (target !== index) pending = tab;
        tab.click();
      } else p.onSelect(options[target]);
    }}>
    <For each={keys()}>{key => p.href ? <li class="nav-item" role="presentation">
      <a class="ux-view-option d-inline-flex align-items-center text-decoration-none"
        classList={{active: p.selected === key}} href={p.href(key)}
        role="tab" id={p.prefix + "-tab-" + key} aria-controls={p.prefix + "-view-" + key}
        aria-selected={p.selected === key} tabIndex={p.selected === key ? 0 : -1}>{p.labels[key]}</a>
    </li> : <li class="nav-item" role="presentation">
      <button type="button" class="ux-view-option" classList={{active: p.selected === key}}
        role="tab" id={p.prefix + "-tab-" + key} aria-controls={p.prefix + "-view-" + key}
        aria-selected={p.selected === key} tabIndex={p.selected === key ? 0 : -1}
        onClick={() => p.onSelect?.(key)}>{p.labels[key]}</button>
    </li>}</For>
  </ul>;
}
