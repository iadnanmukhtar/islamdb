// Match the article at word boundaries, keeping identifiers and URL paths intact.
export function lowercaseArticle(text: string) {
  return text.replace(/(?<![\p{L}\p{N}_/@])Al-(?=\p{L})/gu, "al-");
}

const excluded = "script,style,textarea,code,pre,[contenteditable]:not([contenteditable=false])";
const labels = ["title", "alt", "aria-label", "placeholder"];

export function watchArticleCase() {
  function normalize(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue;
      if (!text?.includes("Al-") || node.parentElement?.closest(excluded)) return;
      const display = lowercaseArticle(text);
      if (display !== text) node.nodeValue = display;
    } else if (node instanceof Element) {
      if (node.matches(excluded)) return;
      for (const attr of labels) {
        const value = node.getAttribute(attr);
        if (!value?.includes("Al-")) continue;
        const display = lowercaseArticle(value);
        if (display !== value) node.setAttribute(attr, display);
      }
    }
  }

  function visit(root: Node) {
    normalize(root);
    if (!root.hasChildNodes()) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) normalize(walker.currentNode);
  }

  visit(document.documentElement);
  const observer = new MutationObserver(records => {
    for (const change of records) {
      if (change.type === "childList") change.addedNodes.forEach(visit);
      else normalize(change.target);
    }
  });
  observer.observe(document.documentElement, {
    subtree: true, childList: true, characterData: true, attributeFilter: labels,
  });
  return () => observer.disconnect();
}
