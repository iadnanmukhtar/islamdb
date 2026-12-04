import type { Row } from "../../shared/data";

export const portableBasmalah = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";

export function portableAyah(verse: Row): string | undefined {
  const alt: string | undefined = verse.body_ar_alt;
  // The alternate text includes the opening that the reader displays separately.
  return alt?.startsWith(portableBasmalah + " ") && verse.num.endsWith(":1")
    ? alt.slice(portableBasmalah.length).trimStart() : alt;
}

// Align base letters across editions so a partial selection stays within the
// selected words even when their spelling, combining marks or pause signs differ.
function portableSlice(display: string, alt: string, start: number, end: number) {
  if (start === 0 && end === display.length) return alt;
  if (display === alt) return alt.slice(start, end);
  const clusters = (s: string) => Array.from(s.matchAll(/\P{M}\p{M}*|\p{M}+/gu));
  const from = clusters(display), to = clusters(alt);
  const letter = (s: string) => s.normalize("NFD").replace(/\p{M}|ـ/gu, "").replace(/[ٱ]/g, "ا").replace(/[ىے]/g, "ي");
  const left = from.map(c => letter(c[0])), right = to.map(c => letter(c[0]));
  const cost = Array.from({length: left.length + 1}, () => new Uint16Array(right.length + 1));
  for (let j = 0; j <= right.length; j++) cost[0][j] = j;
  for (let i = 1; i <= left.length; i++) {
    cost[i][0] = i;
    for (let j = 1; j <= right.length; j++)
      cost[i][j] = Math.min(cost[i-1][j] + 1, cost[i][j-1] + 1,
        cost[i-1][j-1] + Number(left[i-1] !== right[j-1]));
  }
  let i = left.length, j = right.length;
  const offsets = new Map<number, number>([[display.length, alt.length]]);
  while (i || j) {
    if (i && j && cost[i][j] === cost[i-1][j-1] + Number(left[i-1] !== right[j-1])) { i--; j--; }
    else if (j && cost[i][j] === cost[i][j-1] + 1) { j--; continue; }
    else i--;
    offsets.set(from[i].index, to[j]?.index ?? alt.length);
  }
  offsets.set(0, 0);
  const first = from.findLast(c => c.index <= start)?.index ?? 0;
  const last = from.find(c => c.index >= end)?.index ?? display.length;
  return alt.slice(offsets.get(first), offsets.get(last));
}

const selector = "[data-quran-copy]";
function copyRange(range: Range): string | undefined {
  const node = range.commonAncestorContainer;
  const root = node instanceof Element ? node : node.parentElement;
  if (!root) return;
  const enclosing = root.closest<HTMLElement>(selector);
  const elements = enclosing ? [enclosing] : Array.from(root.querySelectorAll<HTMLElement>(selector))
    .filter(el => range.intersectsNode(el));
  if (!elements.length) return;

  const replacements = elements.map(el => {
    const offset = (node: Node, pos: number, fallback: number) => {
      if (!el.contains(node)) return fallback;
      const prefix = document.createRange();
      prefix.selectNodeContents(el);
      prefix.setEnd(node, pos);
      return prefix.toString().length;
    };
    const display = el.textContent || "";
    return portableSlice(display, el.dataset.quranCopy!, offset(range.startContainer, range.startOffset, 0),
      offset(range.endContainer, range.endOffset, display.length));
  });
  if (enclosing) return replacements[0];

  // Keep native paragraph breaks and surrounding translations in mixed selections.
  const fragment = range.cloneContents();
  fragment.querySelectorAll(selector).forEach((el, i) => { el.textContent = replacements[i]; });
  const host = document.createElement("div");
  host.inert = true;
  host.style.cssText = "position:fixed;left:-200vw;top:0;pointer-events:none";
  host.append(fragment);
  document.body.append(host);
  try { return host.innerText; } finally { host.remove(); }
}

export function copyQuranSelection(event: ClipboardEvent) {
  const selection = window.getSelection();
  if (event.defaultPrevented || !event.clipboardData || !selection || selection.isCollapsed ||
      document.activeElement?.matches("input,textarea,[contenteditable=true]")) return;
  const ranges = Array.from({length: selection.rangeCount}, (_, i) => selection.getRangeAt(i));
  const text = ranges.map(copyRange);
  if (text.every(part => part === undefined)) return;
  event.clipboardData.setData("text/plain", text.map((part, i) => part ?? ranges[i].toString()).join("\n"));
  event.preventDefault();
}
