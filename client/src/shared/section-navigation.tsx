import { SectionMenu } from "./section-menu";
import { CountPill } from "./count-pill";
import { For, Show, type JSX } from "solid-js";

export interface SectionDestination {
  label: string;
  href: string;
  value: string;
  current: boolean;
  disabled?: boolean;
  onClick?: JSX.EventHandler<HTMLAnchorElement, MouseEvent>;
  badge?: string;
  badgeLabel?: string;
}

/** Desktop links and the mobile menu represent the same destinations. */
export function SectionNavigation(p: {
  label: string;
  caption: string;
  items: SectionDestination[];
  placeholder?: string;
  class?: string;
  locationLinks?: boolean;
  mobileAction?: JSX.Element;
  navRef?: (el: HTMLElement) => void;
}) {
  const current = () => p.items.find(item => item.current && !item.disabled);
  const link = (item: SectionDestination, desktop = false) => (
    <a href={item.href} onClick={item.onClick} classList={{ current: desktop && item.current }}
      aria-current={item.current ? (p.locationLinks ? "location" : "page") : undefined}>
      {item.label}<Show when={item.badge}> <CountPill label={item.badgeLabel}>{item.badge}</CountPill></Show>
    </a>
  );
  return <nav ref={p.navRef} class={"site-section-nav collection-nav chapter-sections " + (p.class || "")} aria-label={p.label}>
    <SectionMenu label={p.caption} current={current()?.label || p.placeholder || ""} activeId={current()?.value || ""}>
      <table><tbody>
        <For each={p.items}>{item => <Show when={!item.disabled}>
          <tr aria-current={item.current ? "page" : undefined}><td>{link(item)}</td></tr>
        </Show>}</For>
      </tbody></table>
    </SectionMenu>
    {p.mobileAction}
    <For each={p.items}>{item => <Show when={!item.disabled}>{link(item, true)}</Show>}</For>
  </nav>;
}
