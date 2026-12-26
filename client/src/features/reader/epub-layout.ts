import type { EpubSection, Passage } from "./epub-publication";

export type Position = {index:number; leaf?:number | "last"};
type Leaf = {entry:Passage; position:Position};

// CSS columns handle line breaking, RTL runs, widows and inline footnotes. Use
// the resulting column boxes to keep URLs anchored to entries, not pixel offsets.
export function measureBook(spread: HTMLElement, section: EpubSection, columns: number, indices: ReadonlyMap<string,number>) {
  const flows = [...spread.querySelectorAll<HTMLElement>(".epub-flow")];
  const width = flows.length > 1 ? 1 : columns;
  const first = flows[0];
  const step = spread.querySelector(".epub-sheet")!.getBoundingClientRect().width;
  const sign = section.rtl ? -1 : 1;
  function columnOf(element: Element | Range, last = false) {
    const container = element instanceof Range ? element.startContainer.parentElement! : element;
    const flow = container.closest(".epub-flow")!;
    const rects = element.getClientRects();
    const rect = rects[last ? rects.length - 1 : 0];
    if (!rect) return 0;
    const origin = flow.getBoundingClientRect();
    const distance = section.rtl ? origin.right - rect.right : rect.left - origin.left;
    return Math.max(0, Math.floor((distance + 1) / step));
  }
  const starts = section.entries.map((_, i) => columnOf(first.children[i]));
  const ends = section.entries.map((_, i) => columnOf(first.children[i], true));
  // Translation anchors sit in the translated prose. Navigate to the heading
  // above its Arabic text, even when the prose falls on a later leaf.
  const subpassages = Array.from(first.querySelectorAll(".epub-subpassage"), group => ({
    index: indices.get(group.querySelector(".epub-verse[id], span[id]")?.id || ""),
    start: columnOf(group), end: columnOf(group, true),
  }));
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
  // A leaf number alone drifts as the slider reflows a long entry. Remember
  // its first visible text, including when the column starts mid-paragraph.
  function readingStart(column: number) {
    const index = entryAt(column);
    if (column === starts[index]) return;
    const flow = flows[lengths.findIndex(length => length > column)];
    const root = section.entries.length > 1 ? flow.children[index] : flow;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (!node.data.trim()) continue;
      range.selectNodeContents(node);
      if (columnOf(range, true) < column) continue;
      if (columnOf(range) < column) {
        let low = 0, high = node.length - 1;
        while (low < high) {
          const mid = Math.floor((low + high) / 2);
          range.setStart(node, mid);
          if (columnOf(range) < column) low = mid + 1;
          else high = mid;
        }
        range.setStart(node, low);
      }
      return range;
    }
  }
  function position(column: number): Position {
    const i = entryAt(column);
    return {index:section.entries[i].index, leaf:column - starts[i]};
  }
  // Hadith and translation entries start on fresh columns. Keep whole entries
  // for line breaking, but avoid laying out the entire chapter in each copy.
  function prepareTurn(copy: HTMLElement, current: number) {
    if (section.entries.length < 2) return;
    const flow = copy.querySelector(".epub-flow")!;
    const from = entryAt(current);
    const through = entryAt(Math.min(count - 1, current + width - 1));
    flow.replaceChildren(...Array.from(flow.children).slice(from, through + 1));
    copy.style.setProperty("--epub-turn", (-sign * (current - starts[from]) * step) + "px");
  }
  function view(target: Position) {
    const article = section.entries.findLastIndex(entry => entry.index <= target.index);
    // A continuation saved at a smaller page size can now fit on the first
    // leaf. Don't let its old offset advance into a different passage.
    const subpassage = !target.leaf && target.index !== section.entries[article].index
      ? subpassages.find(s => s.index === target.index) : undefined;
    const requested = subpassage?.start ?? starts[article] + Math.max(0, Number(target.leaf) || 0);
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
    const heading = subpassage ?? subpassages.find(s => s.start <= current && s.end >= current);
    return {previous, next, leaves, current, headingIndex:heading?.index ?? target.index,
      translate:(-sign * current * step) + "px"};
  }
  return {view, prepareTurn, columnOf, position, width, section, focusVisibleLinks, readingStart};
}
