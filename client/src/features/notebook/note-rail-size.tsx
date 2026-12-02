import { createSignal, onMount } from "solid-js";

export function NoteRailSize(p: { side: "recent" | "outline" }) {
  let handle!: HTMLDivElement;
  let start = 0,
    width = 0;
  const [size, setSize] = createSignal(240);
  function resize(value: number) {
    const panel = handle.parentElement!;
    const max = Math.min(420, panel.parentElement!.clientWidth * 0.3);
    const next = Math.round(Math.max(140, Math.min(max, value)));
    panel.style.setProperty("--notebook-rail-width", next + "px");
    setSize(next);
  }
  const storage = "notebook-rail-width-" + p.side;
  onMount(() => {
    const saved = Number(localStorage.getItem(storage));
    if (saved) resize(saved);
    else
      setSize(Math.round(handle.parentElement!.getBoundingClientRect().width));
  });
  const direction = p.side === "recent" ? 1 : -1;
  return (
    <div
      ref={handle}
      class="notebook-rail-resize"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      aria-label={
        "Resize " + (p.side === "recent" ? "recent notes" : "heading outline")
      }
      aria-valuemin={140}
      aria-valuemax={420}
      aria-valuenow={size()}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        start = e.clientX;
        width = handle.parentElement!.getBoundingClientRect().width;
        handle.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (handle.hasPointerCapture(e.pointerId))
          resize(width + (e.clientX - start) * direction);
      }}
      onLostPointerCapture={() => localStorage.setItem(storage, String(size()))}
      onKeyDown={(e) => {
        const next = (
          {
            Home: 140,
            End: 420,
            ArrowLeft: size() - 20 * direction,
            ArrowRight: size() + 20 * direction,
          } as Record<string, number>
        )[e.key];
        if (next !== undefined) {
          e.preventDefault();
          resize(next);
          localStorage.setItem(storage, String(size()));
        }
      }}
    />
  );
}
