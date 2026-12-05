import { CountPill } from "./count-pill";
import { For, Show, createSignal, onMount, type JSX } from "solid-js";

export interface SectionDestination {
  label: string;
  href: string;
  value: string;
  current: boolean;
  disabled?: boolean;
  badge?: string;
  badgeLabel?: string;
}

/** Desktop links and the phone picker represent the same destinations. */
export function SectionNavigation(p: {
  label: string;
  pickerLabel: string;
  caption: string;
  items: SectionDestination[];
  onSelect: (value: string) => void;
  placeholder?: string;
  class?: string;
  locationLinks?: boolean;
  mobileAction?: JSX.Element;
  navRef?: (el: HTMLElement) => void;
}) {
  const [ready, setReady] = createSignal(false);
  onMount(() => setReady(true));
  return <nav ref={p.navRef} class={"site-section-nav collection-nav " + (p.class || "")} aria-label={p.label}>
    <label class="collection-mobile">{p.caption}{" "}
      <select aria-label={p.pickerLabel} disabled={!ready() || !p.items.some(item => !item.disabled)}
        onChange={event => p.onSelect(event.currentTarget.value)}>
        <Show when={p.placeholder && !p.items.some(item => item.current && !item.disabled)}>
          <option value="" selected disabled>{p.placeholder}</option>
        </Show>
        <For each={p.items}>{item =>
          <option value={item.value} selected={item.current && !item.disabled} disabled={item.disabled}>
            {item.label}{item.badge && " (" + item.badge + ")"}
          </option>
        }</For>
      </select>
    </label>
    {p.mobileAction}
    <For each={p.items}>{item => <Show when={!item.disabled}>
      <a href={item.href} classList={{ current: item.current }}
        aria-current={item.current ? (p.locationLinks ? "location" : "page") : undefined}>
        {item.label}<Show when={item.badge}> <CountPill label={item.badgeLabel}>{item.badge}</CountPill></Show>
      </a>
    </Show>}</For>
  </nav>;
}
