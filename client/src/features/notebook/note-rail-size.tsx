import { createSignal, onCleanup, onMount } from "solid-js";
import { browserStorage } from "../../shared/browser-storage";
import type { Rail } from "./note-rail";

export function NoteRailSize(p: { side: Rail; mobile: boolean }) {
  let handle!: HTMLDivElement;
  let start = 0, width = 0;
  const [size, setSize] = createSignal(240);
  const [maximum, setMaximum] = createSignal(420);
  const minimum = p.mobile ? 200 : 140;
  const storage = "notebook-rail-width-" + p.side + (p.mobile ? "-drawer" : "");
  const direction = p.side === "recent" ? 1 : -1;
  function resize(value: number) {
    const next = Math.round(Math.min(maximum(), Math.max(minimum, value)));
    handle.parentElement!.style.setProperty("--notebook-rail-width", next + "px");
    setSize(next);
  }
  function remember() {
    try { browserStorage("localStorage")?.setItem(storage, String(size())); }
    catch { /* Dragging still works when storage is restricted. */ }
  }
  onMount(() => {
    const panel = handle.parentElement!;
    const container = p.mobile ? document.documentElement : panel.parentElement!;
    function measure() {
      setMaximum(Math.floor(Math.min(420, container.clientWidth * (p.mobile ? .92 : .3))));
      if (panel.offsetWidth) setSize(panel.offsetWidth);
    }
    measure();
    try {
      const saved = Number(browserStorage("localStorage")?.getItem(storage));
      if (saved > 0) resize(saved);
    } catch { /* Use the default width. */ }
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(panel);
    onCleanup(() => observer.disconnect());
  });
  return (
    <div
      ref={handle}
      class="notebook-rail-resize"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      aria-label={"Resize " + (p.side === "recent" ? "recent notes" : "heading outline")}
      aria-valuemin={minimum}
      aria-valuemax={maximum()}
      aria-valuenow={size()}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        start = e.clientX;
        width = handle.parentElement!.getBoundingClientRect().width;
        handle.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (handle.hasPointerCapture(e.pointerId))
          resize(width + (e.clientX - start) * direction);
      }}
      onLostPointerCapture={remember}
      onKeyDown={(e) => {
        const next = ({
          Home: minimum,
          End: maximum(),
          ArrowLeft: size() - 20 * direction,
          ArrowRight: size() + 20 * direction,
        } as Record<string, number>)[e.key];
        if (next !== undefined) {
          e.preventDefault();
          resize(next);
          remember();
        }
      }}
    />
  );
}
