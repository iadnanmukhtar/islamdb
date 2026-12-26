// Use native ranges so highlights never rewrite Arabic markup or the editor's source.
function highlightStudyText(node: HTMLElement, query: string) {
  if (!CSS.highlights || typeof Highlight === "undefined") return;
  const normalize = (s: string) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\p{M}ـ]/gu, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه");
  const terms = new Set(normalize(query).match(/[\p{L}\p{N}]+/gu));
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const highlight = new Highlight();
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    for (const match of (text.nodeValue || "").matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      if (!terms.has(normalize(match[0]))) continue;
      const range = new Range();
      range.setStart(text, match.index);
      range.setEnd(text, match.index + match[0].length);
      highlight.add(range);
    }
  }
  CSS.highlights.set("ayah-study-match", highlight);
  return () => {
    if (CSS.highlights.get("ayah-study-match") === highlight) CSS.highlights.delete("ayah-study-match");
  };
}

export function revealStudyEntry(panel: HTMLElement, key: string, query: string | null) {
  let clear: (() => void) | undefined;
  let frame = 0;
  const observer = new MutationObserver(reveal);
  function reveal() {
    const entry = panel.querySelector<HTMLElement>('[data-study-entry="' + CSS.escape(key) + '"]');
    if (!entry) return;
    observer.disconnect();
    if (entry instanceof HTMLDetailsElement) {
      for (const item of panel.querySelectorAll("details")) item.open = item === entry;
    }
    if (query) clear = highlightStudyText(entry, query);
    frame = requestAnimationFrame(() => entry.scrollIntoView({ block: "start", behavior: "instant" }));
  }
  observer.observe(panel, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-study-entry"],
  });
  reveal();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    clear?.();
  };
}
