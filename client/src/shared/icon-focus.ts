// Icon actions can still be clicked or focused by a dialog. Keep labeled actions
// in the normal Tab order, including controls whose labels appear on wider screens.
const control = "button, a[href], summary";
const icon = ".bi, svg, .btn-close, .site-account-trigger";
const managed = "[data-icon-only]";

function hasLabel(node: Node): boolean {
  if (node.nodeType === Node.TEXT_NODE) return !!node.textContent?.trim();
  if (!(node instanceof HTMLElement) || node.matches(".bi, .visually-hidden, [hidden], [data-action-count] > span:last-child")) return false;
  if (!node.textContent?.trim() || getComputedStyle(node).display === "none") return false;
  return Array.from(node.childNodes).some(hasLabel);
}

function classify(button: HTMLElement) {
  // Leave widgets with their own keyboard navigation alone.
  if (button.hasAttribute("tabindex") && !button.matches(managed)) return;
  const only = (button.matches(icon) || !!button.querySelector(icon)) &&
    !Array.from(button.childNodes).some(hasLabel);
  if (only === button.matches(managed)) return;
  return {button, only};
}

export function installIconFocus() {
  const pending = new Set<HTMLElement>();
  function collect(node: Element) {
    const button = node.closest<HTMLElement>(control);
    if (button) pending.add(button);
  }
  function scan(root: ParentNode) {
    root.querySelectorAll(icon + ", " + managed).forEach(collect);
  }
  function flush() {
    // Finish reading responsive label styles before changing any attributes.
    for (const change of Array.from(pending, classify)) {
      if (!change) continue;
      const {button, only} = change;
      button.toggleAttribute("data-icon-only", only);
      if (only) button.tabIndex = -1;
      else button.removeAttribute("tabindex");
    }
    pending.clear();
  }
  function refresh() {
    scan(document);
    flush();
  }
  // Process only the affected controls when a route, dialog or reader page mounts.
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.target instanceof Element) collect(record.target);
      else if (record.target.parentElement) collect(record.target.parentElement);
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(icon)) collect(node);
        if (node.childElementCount) scan(node);
      }
    }
    flush();
  });
  refresh();
  observer.observe(document.body, {subtree: true, childList: true, characterData: true});
  let width = window.innerWidth;
  function resize() {
    if (width === window.innerWidth) return;
    width = window.innerWidth;
    refresh();
  }
  window.addEventListener("resize", resize);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", resize);
  };
}
