// A single EPUB text flow can span both leaves. Clip visual copies at the
// spine so neither animation moves the live links or changes pagination.
function paper(spread: HTMLElement, prepare?: (copy: HTMLElement) => void) {
  const copy = spread.cloneNode(true) as HTMLElement;
  prepare?.(copy);
  // The selected translation, word menus and dialogs belong to the live UI.
  for (const overlay of copy.querySelectorAll(".quran-mushaf-marquee, dialog, [popover]")) overlay.remove();
  for (const el of copy.querySelectorAll("[id], [data-ayah], [data-mushaf-page]")) {
    el.removeAttribute("id");
    el.removeAttribute("data-ayah");
    el.removeAttribute("data-mushaf-page");
  }
  return copy;
}

export function createPageTurn(prepare?: (copy: HTMLElement) => void) {
  let pending: {stage: HTMLElement; outgoing: HTMLElement; right: boolean; single: boolean} | undefined;
  let layer: HTMLElement | undefined;
  function cancel() {
    pending = undefined;
    layer?.remove();
    layer = undefined;
  }

  // Keep the last complete spread on screen while the next section loads.
  function begin(spread: HTMLElement, right: boolean, single = false) {
    cancel();
    if (!spread.isConnected || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const stage = document.createElement("div");
    stage.dataset.pageTurn = right ? "right" : "left";
    stage.inert = true;
    stage.setAttribute("aria-hidden", "true");
    const rect = spread.getBoundingClientRect();
    Object.assign(stage.style, {
      top: spread.offsetTop + "px", left: spread.offsetLeft + "px",
      width: rect.width + "px", height: rect.height + "px",
    });
    const outgoing = paper(spread, prepare);
    if (single) stage.dataset.single = "";
    stage.append(outgoing);
    spread.after(stage);
    layer = stage;
    pending = {stage, outgoing, right, single};
  }

  function finish(spread: HTMLElement) {
    if (!pending) return;
    const {stage, outgoing, right, single} = pending;
    pending = undefined;
    if (!spread.isConnected || matchMedia("(prefers-reduced-motion: reduce)").matches) return cancel();
    const incoming = paper(spread, prepare);
    if (!single) {
      const leftHalf = "inset(0 50% 0 0)", rightHalf = "inset(0 0 0 50%)";
      const stationary = outgoing.cloneNode(true) as HTMLElement;
      stationary.style.clipPath = incoming.style.clipPath = right ? rightHalf : leftHalf;
      outgoing.style.clipPath = right ? leftHalf : rightHalf;
      stage.prepend(stationary);
    } else {
      outgoing.style.transformOrigin = right ? "right" : "left";
      incoming.style.transformOrigin = right ? "left" : "right";
    }
    stage.append(incoming);
    const angle = right ? 88 : -88;
    const bent = (degrees: number) => ({
      transform: "perspective(75rem) rotateY(" + degrees + "deg)", filter: "brightness(.84)", visibility: "visible",
    });
    const flat = {transform: "perspective(75rem) rotateY(0)", filter: "brightness(1)", visibility: "visible"};
    outgoing.style.visibility = incoming.style.visibility = "hidden";
    outgoing.animate([flat, bent(angle)], {
      duration: 200, easing: "cubic-bezier(.75,0,.8,.28)",
    });
    const land = incoming.animate([bent(-angle), flat], {
      delay: 200, duration: 220, easing: "cubic-bezier(.2,.72,.25,1)", fill: "forwards",
    });
    land.onfinish = land.oncancel = () => { if (layer === stage) cancel(); };
  }
  return {begin, finish, cancel};
}
