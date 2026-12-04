const selector = "pre > code.language-mermaid";
let library: Promise<typeof import("mermaid").default> | undefined;
let diagramId = 0;

function loadMermaid() {
  return library ??= import("mermaid").then(({default: mermaid}) => {
    mermaid.initialize({startOnLoad: false, securityLevel: "strict", htmlLabels: false, suppressErrorRendering: true});
    return mermaid;
  }).catch(error => {
    library = undefined;
    throw error;
  });
}

async function renderDiagram(code: Element, root: HTMLElement) {
  const block = code.parentElement!;
  try {
    const mermaid = await loadMermaid();
    if (!root.contains(block)) return;
    const {svg} = await mermaid.render("notebook-diagram-" + ++diagramId, code.textContent || "");
    const diagram = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
    const image = document.createElement("img");
    image.className = "notebook-mermaid";
    image.alt = diagram.querySelector("title")?.textContent || diagram.getAttribute("aria-roledescription") || "Mermaid diagram";
    const width = Number(diagram.getAttribute("viewBox")?.split(/\s+/)[2]);
    if (width > 0) image.width = Math.ceil(width);
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await image.decode();
    if (root.contains(block)) block.replaceWith(image);
  } catch {
    // Keep the authored source available for correction or an offline retry.
    block.title = "Couldn’t render this Mermaid diagram.";
  }
}

export function renderNoteDiagrams(root: HTMLElement) {
  return Promise.all(Array.from(root.querySelectorAll(selector), code => renderDiagram(code, root)));
}

export function observeNoteDiagrams(root: HTMLElement) {
  // CodeMirror remounts formatted blocks as the selection and viewport move.
  const observer = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (!(node instanceof Element)) continue;
      const codes = node.matches(selector) ? [node] : node.querySelectorAll(selector);
      for (const code of codes) if (root.contains(code)) void renderDiagram(code, root);
    }
  });
  observer.observe(root, {childList: true, subtree: true});
  void renderNoteDiagrams(root);
  return () => observer.disconnect();
}
