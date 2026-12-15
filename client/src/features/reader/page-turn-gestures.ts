// A rightward swipe advances a right-to-left book. Wheel deltas use the
// opposite sign because they describe the movement of the viewport.
export function attachPageTurnGestures(
  element: HTMLElement,
  turn: (direction: -1 | 1) => void,
  rtl: () => boolean,
) {
  const listeners = new AbortController();
  const {signal} = listeners;
  const swipe = (dx: number) => turn((dx > 0) === rtl() ? 1 : -1);
  const horizontal = (dx: number, dy: number) => Math.abs(dx) > 1.25 * Math.abs(dy);
  let start: PointerEvent | undefined;
  let suppressClick = false;

  // Mushaf words are buttons. Swipes can start there, but leave the word
  // details dialog and other interactive controls to their own handlers.
  function onControl(target: EventTarget | null) {
    return target instanceof Element && (element.contains(target.closest("dialog")) ||
      !!target.closest("a, button:not([data-ayah]), input, select, textarea, [contenteditable], [role=slider]"));
  }

  element.addEventListener("pointerdown", e => {
    start = undefined;
    suppressClick = false;
    if (!e.isPrimary || e.button !== 0 || e.defaultPrevented || onControl(e.target)) return;
    start = e;
  }, {signal});
  element.addEventListener("pointercancel", () => { start = undefined; }, {signal});
  element.addEventListener("pointerup", e => {
    const from = start;
    start = undefined;
    if (!from || from.pointerId !== e.pointerId || e.defaultPrevented) return;
    const dx = e.clientX - from.clientX;
    if (Math.abs(dx) <= 36 || !horizontal(dx, e.clientY - from.clientY)) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && element.contains(selection.anchorNode)) return;
    suppressClick = true;
    swipe(dx);
  }, {signal});
  element.addEventListener("click", e => {
    if (!suppressClick || !e.detail) return;
    suppressClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, {capture:true, signal});

  // Trackpads emit a burst of wheel events, including momentum after release.
  let lastWheel = 0, distance = 0, turned = false;
  element.addEventListener("wheel", e => {
    if (e.ctrlKey || e.defaultPrevented || !horizontal(e.deltaX, e.deltaY) || onControl(e.target)) return;
    e.preventDefault();
    if (e.timeStamp - lastWheel > 180) {
      distance = 0;
      turned = false;
    }
    lastWheel = e.timeStamp;
    distance += e.deltaX * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
    if (!turned && Math.abs(distance) > 45) {
      turned = true;
      swipe(-distance);
    }
  }, {passive:false, signal});

  return () => listeners.abort();
}
