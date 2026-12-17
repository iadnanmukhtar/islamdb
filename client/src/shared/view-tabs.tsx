import { For } from "solid-js";

export function ViewTabs<Key extends string>(p: {
  id: string;
  prefix: string;
  label: string;
  labels: Record<Key, string>;
  selected: Key;
  onSelect: (key: Key) => void;
}) {
  const keys = Object.keys(p.labels) as Key[];
  return <ul class="nav ux-view-selector ux-view-selector-tabs book-contents-tabs mb-3" id={p.id} role="tablist" aria-label={p.label}
    onKeyDown={event => {
      const index = keys.indexOf(p.selected);
      const targets: Record<string, number> = {
        ArrowRight: (index + 1) % keys.length,
        ArrowLeft: (index + keys.length - 1) % keys.length,
        Home: 0,
        End: keys.length - 1,
      };
      const target = targets[event.key];
      if (target === undefined) return;
      event.preventDefault();
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[target].focus();
      p.onSelect(keys[target]);
    }}>
    <For each={keys}>{key => <li class="nav-item" role="presentation">
      <button type="button" class="ux-view-option" classList={{active: p.selected === key}}
        role="tab" id={p.prefix + "-tab-" + key} aria-controls={p.prefix + "-view-" + key}
        aria-selected={p.selected === key} tabIndex={p.selected === key ? 0 : -1}
        onClick={() => p.onSelect(key)}>{p.labels[key]}</button>
    </li>}</For>
  </ul>;
}
