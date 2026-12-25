const headingSelector = "h1,h2,h3,h4,h5,h6";
export type NoteHeading = { element: HTMLElement; text: string; depth: number };

// Keep folding in the preview DOM so disclosure state never enters saved Markdown.
export function noteOutline(
  root: HTMLElement,
  paper: HTMLElement,
  change: (rows: NoteHeading[]) => void,
  active: (heading: HTMLElement | undefined) => void,
) {
  const collapsed = new Set<HTMLElement>();
  let headings: NoteHeading[] = [];
  let initialized = false;
  const level = (heading: HTMLElement) => Number(heading.dataset.noteHeadingLevel || heading.tagName[1]);
  function members(heading: HTMLElement) {
    const nodes: Element[] = [];
    // The offline Markdown renderer may wrap consecutive blocks in .prose.
    for (
      let node = heading.nextElementSibling;
      node;
      node = node.nextElementSibling
    ) {
      if (node.matches(headingSelector) && level(node as HTMLElement) <= level(heading))
        break;
      nodes.push(node);
    }
    return nodes;
  }
  function position() {
    const top = paper.getBoundingClientRect().top + 40;
    const visible = headings.filter((h) => h.element.getClientRects().length);
    active(
      (
        visible
          .filter((h) => h.element.getBoundingClientRect().top <= top)
          .pop() || visible[0]
      )?.element,
    );
  }
  function fold() {
    root
      .querySelectorAll(".notebook-section-folded")
      .forEach((node) => node.classList.remove("notebook-section-folded"));
    for (const heading of collapsed) {
      if (!root.contains(heading)) collapsed.delete(heading);
      else
        members(heading).forEach((node) =>
          node.classList.add("notebook-section-folded"),
        );
    }
    for (const h of headings) {
      const button = h.element.querySelector("button[data-heading-fold]");
      button?.setAttribute("aria-expanded", String(!collapsed.has(h.element)));
      button?.setAttribute(
        "aria-label",
        (collapsed.has(h.element) ? "Expand " : "Collapse ") + h.text,
      );
    }
    position();
  }
  function read() {
    const next = Array.from(root.querySelectorAll<HTMLElement>(headingSelector))
      .filter((el) => !el.closest("blockquote,.footnotes,[data-notebook-raw]"))
      .map((element) => ({
        element,
        text: element.textContent?.trim() || "",
        depth: level(element),
      }));
    if (initialized && headings.length === next.length && headings.every((h,i) =>
      h.element === next[i].element && h.text === next[i].text && h.depth === next[i].depth)) return;
    initialized = true;
    headings = next;
    for (const { element } of headings) {
      if (element.querySelector("[data-heading-fold]")) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.headingFold = "";
      button.innerHTML =
        '<i class="bi bi-chevron-right" aria-hidden="true"></i>';
      button.onclick = (e) => {
        e.stopPropagation();
        if (collapsed.has(element)) collapsed.delete(element);
        else collapsed.add(element);
        fold();
      };
      element.prepend(button);
    }
    change(headings);
    fold();
  }
  const observer = new MutationObserver(read);
  observer.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
  });
  paper.addEventListener("scroll", position, { passive: true });
  read();
  return {
    jump(heading: HTMLElement) {
      for (const parent of collapsed)
        if (members(parent).some((el) => el.contains(heading)))
          collapsed.delete(parent);
      fold();
      paper.scrollTop += heading.getBoundingClientRect().top - paper.getBoundingClientRect().top;
      active(heading);
    },
    dispose() {
      observer.disconnect();
      paper.removeEventListener("scroll", position);
    },
  };
}
