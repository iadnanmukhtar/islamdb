import "./footnote-preview.css";

// An editor can keep the definition off screen or expose its Markdown at the caret.
export const liveFootnoteBodies = new WeakMap<HTMLElement, () => HTMLElement>();

// Rendered references point to fragment IDs. Editable references retain the
// Markdown label so the preview can read the current, unsaved definition.
export function installFootnotePreview() {
  const selector = ".footnote-ref a[href^='#'],a.footnote-ref[href^='#'],[data-footnote-ref]";
  let anchor: HTMLElement | undefined, popup: HTMLElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touch: Element | null = null, lastTouch: Element | null = null;
  const listeners = new AbortController();
  const signal = listeners.signal;
  const element = (event: Event) => event.target instanceof Element ? event.target : null;
  function hide() {
    clearTimeout(timer);
    if (anchor && popup) {
      const remaining = (anchor.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== popup!.id);
      if (remaining.length) anchor.setAttribute("aria-describedby", remaining.join(" "));
      else anchor.removeAttribute("aria-describedby");
    }
    lastTouch = null;
    popup?.remove();
    popup = anchor = undefined;
    observer.disconnect();
  }
  const observer = new MutationObserver(() => {
    if (!anchor?.isConnected || !anchor.getClientRects().length) hide();
  });
  function position() {
    if (!anchor || !popup) return;
    const r = anchor.getBoundingClientRect();
    if (!r.height || r.bottom < 0 || r.top > innerHeight) return hide();
    const above = r.top - popup.offsetHeight - 8;
    popup.style.left = Math.max(8, Math.min(innerWidth-popup.offsetWidth-8, r.left+(r.width-popup.offsetWidth)/2)) + "px";
    popup.style.top = Math.max(8, Math.min(innerHeight-popup.offsetHeight-8, above >= 8 ? above : r.bottom+8)) + "px";
  }
  function show(marker: HTMLElement) {
    clearTimeout(timer);
    if (anchor === marker) return;
    hide();
    const label = marker.dataset.footnoteRef;
    const root = marker.closest(".notebook-live-editor,.community-reading-body,.prose");
    if (label === undefined && !(marker as HTMLAnchorElement).hash.slice(1)) return;
    const note = label !== undefined
      ? root?.querySelector('[data-footnote="' + CSS.escape(label) + '"] .community-footnote-body') ?? liveFootnoteBodies.get(marker)?.()
      : root?.querySelector("#"+CSS.escape((marker as HTMLAnchorElement).hash.slice(1))) ||
        document.getElementById((marker as HTMLAnchorElement).hash.slice(1));
    if (!note) return;
    const copy = note.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(".footnote-backref,button").forEach(node => node.remove());
    copy.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
    anchor = marker;
    popup = document.createElement("aside");
    popup.className = "reading-footnote-preview";
    popup.id = "reading-footnote-tooltip";
    popup.setAttribute("role","tooltip");
    popup.dir = note.querySelector("[dir]")?.getAttribute("dir") || marker.closest("[dir]")?.getAttribute("dir") || "auto";
    popup.lang = note.closest("[lang]")?.getAttribute("lang") || "";
    // The popup lives outside the EPUB's scaled text container.
    if (note.closest(".epub-text")) {
      popup.classList.add("epub-note-preview");
      popup.style.fontSize = getComputedStyle(note).fontSize;
    }
    popup.append(...copy.childNodes);
    (marker.closest("dialog[open]") || document.body).append(popup);
    marker.setAttribute("aria-describedby", [marker.getAttribute("aria-describedby"), popup.id].filter(Boolean).join(" "));
    position();
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","open"]});
  }
  function enter(event: Event) {
    const target = element(event);
    if (popup?.contains(target)) { clearTimeout(timer); return; }
    const marker = target?.closest<HTMLElement>(selector);
    if (marker) show(marker);
  }
  function leave(event: Event) {
    if (!anchor) return;
    const next = (event as FocusEvent).relatedTarget;
    if (next instanceof Node && (popup?.contains(next) || anchor.contains(next))) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (document.activeElement !== anchor) hide(); },150);
  }
  document.addEventListener("mouseover", enter, {signal});
  document.addEventListener("focusin", enter, {signal});
  document.addEventListener("mouseout", leave, {signal});
  document.addEventListener("focusout", leave, {signal});
  document.addEventListener("pointerdown", event => {
    const marker = element(event)?.closest(selector);
    touch = event.pointerType === "touch" && marker !== lastTouch ? marker || null : null;
    if (!marker && !popup?.contains(element(event))) hide();
  }, {signal});
  document.addEventListener("click", event => {
    const marker = element(event)?.closest<HTMLElement>(selector);
    if (marker && (marker === touch || marker.hasAttribute("data-footnote-ref"))) {
      event.preventDefault();
      show(marker);
      lastTouch = marker;
    } else if (marker || element(event)?.closest(".footnote-backref")) {
      // In a scrolling introduction the address may already point at a single
      // article. A native hash navigation would replace the mounted chapter.
      const link = element(event)?.closest<HTMLAnchorElement>("a[href^='#']");
      const article = link?.closest("[data-article-url], .epub-scroll");
      if (link && article && !event.button && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        const target = document.getElementById(link.hash.slice(1));
        if (target && article.contains(target)) {
          event.preventDefault();
          history.replaceState(history.state, "", link.hash);
          if (article.matches(".epub-scroll")) {
            article.scrollTop += target.getBoundingClientRect().top - article.getBoundingClientRect().top - 8;
          } else target.scrollIntoView({behavior: "instant"});
        }
      }
      event.stopPropagation();
      hide();
    }
    touch = null;
  }, {capture:true, signal});
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && popup) {event.preventDefault(); event.stopPropagation(); hide();}
  }, {capture:true, signal});
  document.addEventListener("scroll",position,{capture:true,passive:true,signal});
  window.addEventListener("resize",position,{signal});
  return () => { listeners.abort(); hide(); };
}
