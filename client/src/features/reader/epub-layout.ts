import type { EpubSection, Passage } from "./epub-publication";

export type Position = {index:number; leaf?:number | "last"};
type Leaf = {entry:Passage; position:Position};

// CSS columns handle line breaking, RTL runs, widows and inline footnotes. Use
// the resulting column boxes to keep URLs anchored to entries, not pixel offsets.
export function measureBook(spread: HTMLElement, section: EpubSection, columns: number) {
  const flows = [...spread.querySelectorAll<HTMLElement>(".epub-flow")];
  const width = flows.length > 1 ? 1 : columns;
  const first = flows[0];
  const step = spread.querySelector(".epub-sheet")!.getBoundingClientRect().width;
  const sign = section.rtl ? -1 : 1;
  function columnOf(element: Element, last = false) {
    const flow = element.closest(".epub-flow")!;
    const rects = element.getClientRects();
    const rect = rects[last ? rects.length - 1 : 0];
    if (!rect) return 0;
    const origin = flow.getBoundingClientRect();
    const distance = section.rtl ? origin.right - rect.right : rect.left - origin.left;
    return Math.max(0, Math.floor((distance + 1) / step));
  }
  const starts = section.entries.map((_, i) => columnOf(first.children[i]));
  const ends = section.entries.map((_, i) => columnOf(first.children[i], true));
  const lengths = flows.map(flow => columnOf(flow.lastElementChild!, true) + 1);
  const count = Math.max(...lengths);
  const start = section.entries[0].index;
  // Clipping the other columns hides them visually but leaves their links
  // tabbable. Measure once per reflow so a key press never forces layout.
  const links = Array.from(spread.querySelectorAll<HTMLAnchorElement>(".epub-flow a[href]"),
    link => ({link, start:columnOf(link), end:columnOf(link, true)}));
  function focusVisibleLinks(current: number) {
    for (const {link, start, end} of links) {
      const tabIndex = end >= current && start < current + width ? 0 : -1;
      if (link.tabIndex !== tabIndex) link.tabIndex = tabIndex;
    }
  }
  const entryAt = (column: number) => Math.max(0, ends.findIndex(n => n >= column));
  function position(column: number): Position {
    const i = entryAt(column);
    return {index:section.entries[i].index, leaf:column - starts[i]};
  }
  function view(target: Position) {
    const article = section.entries.findLastIndex(entry => entry.index <= target.index);
    // A continuation saved at a smaller page size can now fit on the first
    // leaf. Don't let its old offset advance into a different passage.
    const requested = starts[article] + Math.max(0, Number(target.leaf) || 0);
    const limit = section.entries.length > 1 ? ends[article] : count - 1;
    const current = target.leaf === "last" ? Math.floor((count - 1) / width) * width :
      Math.min(limit, requested);
    const previous: Position | undefined = current > 0 ? position(Math.max(0,current - width)) :
      start > 0 ? {index:start - 1, leaf:"last"} : undefined;
    const next = current + width < count ? position(current + width) : {index:section.end};
    const leaves = Array.from({length:columns}, (_, side): Leaf | undefined => {
      const col = current + (width === 1 ? 0 : section.rtl ? 1 - side : side);
      if (col >= lengths[flows.length === 1 ? 0 : side]) return;
      const entry = section.entries[entryAt(col)];
      return {entry, position:position(col)};
    });
    return {previous, next, leaves, current, translate:(-sign * current * step) + "px"};
  }
  return {view, columnOf, position, width, section, focusVisibleLinks};
}
