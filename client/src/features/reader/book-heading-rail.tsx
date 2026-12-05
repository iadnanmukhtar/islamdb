import "./book-heading-rail.css";
import { followCurrentHeading } from "../../shared/follow-current-heading";
import type { JSX } from "solid-js";

/** Content owners supply their own anchors, labels and active heading. Scroll only the list. */
export function BookHeadingRail(p: {
  class: string;
  label: string;
  title?: JSX.Element;
  listClass?: string;
  asideLabel?: string;
  header?: JSX.Element;
  children: JSX.Element;
  followCurrent?: boolean;
  listRef?: (list: HTMLElement) => void;
  contents?: boolean;
}) {
  return <aside class={p.class + " book-heading-rail"} aria-label={p.asideLabel || p.label} data-toc-heading-rail={p.contents ? "" : undefined}>
    {p.title && <h2 class="ux-rail-title">{p.title}</h2>}
    {p.header}
    <nav class={p.listClass || "book-heading-list ux-menu-list"} aria-label={p.label} ref={el => {
      if (p.followCurrent !== false) followCurrentHeading(el);
      p.listRef?.(el);
    }}>{p.children}</nav>
  </aside>;
}
