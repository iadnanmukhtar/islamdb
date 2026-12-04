export interface Point {
  node: Node;
  offset: number;
}
export function caretOffset(
  editor: { value: string },
  surface: HTMLElement,
  event: MouseEvent,
): number;
export function caretOffset(
  editor: { value: string },
  surface: HTMLElement,
  event: null,
  offset: number,
): Range | null;
export function caretOffset(
  editor: { value: string },
  surface: HTMLElement,
  event: null,
  offset: undefined,
  point: Point,
): number;
export function caretOffset(
  editor: { value: string },
  surface: HTMLElement,
  event: MouseEvent | null,
  sourceCaret?: number,
  point?: Point,
) {
  const locatingPreview = sourceCaret !== undefined;
  let lastRange = null;
  const renderedRange = (part: Node, index: number) => {
    const range = document.createRange();
    range.setStart(part, index);
    range.collapse(true);
    return range;
  };
  let node: Node | undefined,
    offset = 0;
  if (!locatingPreview) {
    const caret = event
      ? document.caretPositionFromPoint?.(event.clientX, event.clientY)
      : null;
    const range = caret
      ? null
      : event
        ? document.caretRangeFromPoint?.(event.clientX, event.clientY)
        : window.getSelection()?.rangeCount
          ? window.getSelection()!.getRangeAt(0)
          : null;
    node = point?.node || caret?.offsetNode || range?.startContainer;
    offset = point
      ? point.offset
      : caret
        ? caret.offset
        : (range?.startOffset ?? 0);
    if (!node || node.nodeType !== Node.TEXT_NODE || !surface.contains(node)) {
      if (!event) return 0;
      // Paragraph margins, blank space and some browser hit tests return an
      // element (or nothing). Resolve the nearest rendered text, never note end.
      const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
      const probe = document.createRange();
      let part,
        nearest = null,
        best = Infinity;
      const distance = (rect: DOMRect) => {
        const dy = Math.max(
          rect.top - event.clientY,
          event.clientY - rect.bottom,
          0,
        );
        const dx = Math.max(
          rect.left - event.clientX,
          event.clientX - rect.right,
          0,
        );
        return dy * 100000 + dx;
      };
      while ((part = walker.nextNode() as Text | null)) {
        if (
          !part.data.trim() ||
          part.parentElement?.closest(
            "button, .footnote-backref, .community-footnote-label, .community-advanced-tools, [data-footnote-ref]",
          )
        )
          continue;
        probe.selectNodeContents(part);
        for (const rect of probe.getClientRects()) {
          if (!rect.height) continue;
          const score = distance(rect);
          if (score < best) {
            best = score;
            nearest = part as Text;
          }
        }
      }
      if (!nearest) return 0;
      node = nearest;
      offset = 0;
      best = Infinity;
      // Collapsed ranges give visual caret positions even in right-to-left text.
      for (let i = 0; i <= nearest.length; i++) {
        if (i && i < nearest.length && /[\uDC00-\uDFFF]/.test(nearest.data[i]))
          continue;
        probe.setStart(node, i);
        probe.collapse(true);
        for (const rect of probe.getClientRects()) {
          if (!rect.height) continue;
          const score = distance(rect);
          if (score < best) {
            best = score;
            offset = i;
          }
        }
      }
    }
  }

  // Decode source escapes/entities while retaining UTF-16 textarea offsets.
  const source = editor.value,
    positions = [],
    decoder = document.createElement("textarea");
  let text = "";
  for (let i = 0; i < source.length;) {
    const start = i;
    let value = source[i++];
    if (value.charCodeAt(0) === 92 && /[!-/:-@[-`{-~]/.test(source[i] || "")) {
      value = source[i++];
    } else if (value === "&") {
      const entity = source
        .slice(start)
        .match(/^&(?:#[xX][\da-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/);
      if (entity) {
        decoder.innerHTML = entity[0];
        value = decoder.value;
        i = start + entity[0].length;
      }
    }
    for (let j = 0; j < value.length; j++) positions.push(start);
    text += value;
  }
  positions.push(source.length);
  const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
  let cursor = 0,
    part;
  while ((part = walker.nextNode() as Text | null)) {
    if (
      part.parentElement?.closest(
        "button, .footnote-backref, .community-footnote-label, .community-advanced-tools, [data-footnote-ref]",
      )
    )
      continue;
    // Arabic underline adds a display-only Unicode combining overline.
    const overlined = part.parentElement?.closest("[data-notebook-overline]");
    const value = overlined ? part.data.replace(/\u0305/g, "") : part.data;
    const sourceOffset = overlined
      ? part.data.slice(0, offset).replace(/\u0305/g, "").length
      : offset;
    if (!value.trim()) {
      if (part === node) return positions[cursor];
      continue;
    }
    // Walking in document order disambiguates repeated words and paragraphs.
    let start = text.indexOf(value, cursor);
    if (start < 0) {
      // Inline code and Markdown hard breaks can normalize whitespace.
      let matched = cursor;
      for (let j = 0; j < value.length; j++) {
        const next = text.indexOf(value[j], matched);
        if (next < 0) break;
        if (part === node && j === sourceOffset) return positions[next];
        matched = next + 1;
      }
      if (part === node) return positions[matched];
      continue;
    }
    if (locatingPreview) {
      if (sourceCaret <= positions[start + value.length]) {
        let index = 0;
        while (index < value.length && positions[start + index] < sourceCaret)
          index++;
        if (overlined) {
          let visible = 0,
            rendered = 0;
          while (rendered < part.length && visible < index) {
            if (part.data[rendered++] !== "\u0305") visible++;
          }
          index = rendered;
        }
        return renderedRange(part, index);
      }
      lastRange = renderedRange(part, part.length);
    }
    if (part === node)
      return positions[start + Math.min(sourceOffset, value.length)];
    cursor = start + value.length;
  }
  // Whitespace outside text nodes uses the nearest preceding source position.
  return locatingPreview ? lastRange : positions[cursor];
}
