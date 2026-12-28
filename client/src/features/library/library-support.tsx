import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { Icon } from "../../shared/icon";

export function LibrarySupport(p: { shelf: () => HTMLElement | undefined }) {
  const [overShelf, setOverShelf] = createSignal(true);
  const key = "hadithdb:bmcWidgetDismissed";
  const [visible, setVisible] = createSignal(false);
  const [open, setOpen] = createSignal(false);
  const [drag, setDrag] = createSignal(0);
  let start: number | undefined;
  onMount(() => {
    // Leave the first screen clear for the carousel and its tap targets.
    const shelf = p.shelf();
    if (shelf) {
      const observer = new IntersectionObserver(([entry]) => {
        setOverShelf(entry.isIntersecting || entry.boundingClientRect.top >= innerHeight);
      });
      observer.observe(shelf);
      onCleanup(() => observer.disconnect());
    }
    try { setVisible(sessionStorage.getItem(key) !== "1"); }
    catch { setVisible(true); }
  });
  function dismiss() {
    setVisible(false);
    try { sessionStorage.setItem(key, "1"); } catch { /* Storage is optional. */ }
  }
  return <Show when={visible()}>
    <div class="library-support position-fixed" classList={{"over-shelf": overShelf() && !open()}}>
      <button type="button" class="library-support-toggle rounded-circle d-flex align-items-center justify-content-center"
        aria-label="Buy Me a Coffee" aria-expanded={open()} style={{ transform: "translateX(" + drag() + "px)" }}
        onPointerDown={e => { if (e.button === 0) { start = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); } }}
        onPointerMove={e => { if (start !== undefined) setDrag(e.clientX - start); }}
        onPointerCancel={() => { start = undefined; setDrag(0); }}
        onPointerUp={() => { if (Math.abs(drag()) >= 16) dismiss(); start = undefined; setDrag(0); }}
        onClick={() => setOpen(!open())}>
        <Show when={!open()} fallback={<Icon name="x-lg" />}><span class="library-support-cup" aria-hidden="true" /></Show>
      </button>
      <button type="button" class="library-support-remove rounded-circle" aria-label="Remove Buy Me a Coffee button" onClick={dismiss}><Icon name="x-lg" /></button>
      <Show when={open()}><iframe title="Buy Me a Coffee" src="https://www.buymeacoffee.com/widget/page/adnanmukhtar?description=Support%20me%20on%20Buy%20me%20a%20coffee!&amp;color=%235F7FFF" /></Show>
    </div>
  </Show>;
}
