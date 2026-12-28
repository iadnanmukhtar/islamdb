import "./book-heading-rail.css";
import { followCurrentHeading } from "../../shared/follow-current-heading";
import { InlineFilter, type FilterOptions } from "../../shared/filter-search";
import type { JSX } from "solid-js";

/** Content owners supply their own anchors, labels and active heading. Scroll only the list. */
export function BookHeadingRail(p: {
  class: string;
  label: string;
  title?: JSX.Element;
  listClass?: string;
  asideLabel?: string;
  filter?: FilterOptions;
  header?: JSX.Element;
  children: JSX.Element;
  followCurrent?: boolean;
  listRef?: (list: HTMLElement) => void;
  contents?: boolean;
}) {
  const heading = () => <h2 class="ux-rail-title">{p.title}</h2>;
  return <aside class={p.class + " book-heading-rail"} aria-label={p.asideLabel || p.label} data-toc-heading-rail={p.contents ? "" : undefined}>
    {p.filter ? <InlineFilter {...p.filter}>{heading()}</InlineFilter> : p.title && heading()}
    {p.header}
    <nav class={p.listClass || "book-heading-list ux-menu-list"} aria-label={p.label} ref={el => {
      if (p.followCurrent !== false) followCurrentHeading(el);
      p.listRef?.(el);
    }}>{p.children}</nav>
  </aside>;
}
