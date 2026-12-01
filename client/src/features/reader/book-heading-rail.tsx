import "./book-heading-rail.css";
import { onCleanup, onMount, type JSX } from "solid-js";

/** Content owners supply their own anchors, labels and active heading. Scroll only the list. */
export function BookHeadingRail(p: {
  class: string;
  label: string;
  listClass?: string;
  asideLabel?: string;
  header?: JSX.Element;
  children: JSX.Element;
  listRef?: (list: HTMLElement) => void;
  contents?: boolean;
}) {
  let list!: HTMLElement;
  onMount(() => {
    function revealCurrent() {
      const link = list.querySelector('[aria-current="location"],[aria-current="page"]');
      if (!link || !list.clientHeight || list.scrollHeight <= list.clientHeight) return;
      const row = link.getBoundingClientRect(), bounds = list.getBoundingClientRect();
      if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
      else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
    }
    const observer = new MutationObserver(revealCurrent);
    observer.observe(list, {attributes:true,attributeFilter:["aria-current"],childList:true,subtree:true});
    const resize = new ResizeObserver(revealCurrent);
    resize.observe(list);
    onCleanup(() => {observer.disconnect();resize.disconnect();});
  });
  return <aside class={p.class + " book-heading-rail"} aria-label={p.asideLabel || "Book contents"} data-toc-heading-rail={p.contents ? "" : undefined}>
    {p.header}
    <nav class={p.listClass || "book-heading-list"} aria-label={p.label} ref={el => {list=el;p.listRef?.(el);}}>{p.children}</nav>
  </aside>;
}
