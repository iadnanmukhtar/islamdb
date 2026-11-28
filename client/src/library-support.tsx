import { createSignal, onMount, Show } from "solid-js";
import { Icon } from "./unlocked-shell";

export function LibrarySupport() {
  const key = "hadithdb:bmcWidgetDismissed";
  const [visible, setVisible] = createSignal(false);
  const [open, setOpen] = createSignal(false);
  const [drag, setDrag] = createSignal(0);
  let start: number | undefined;
  onMount(() => {
    try { setVisible(sessionStorage.getItem(key) !== "1"); }
    catch { setVisible(true); }
  });
  function dismiss() {
    setVisible(false);
    try { sessionStorage.setItem(key, "1"); } catch { /* Storage is optional. */ }
  }
  return <Show when={visible()}>
    <div class="library-support position-fixed">
      <button type="button" class="support-toggle rounded-circle d-flex align-items-center justify-content-center"
        aria-label="Buy Me a Coffee" aria-expanded={open()} style={{ transform: "translateX(" + drag() + "px)" }}
        onPointerDown={e => { if (e.button === 0) { start = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); } }}
        onPointerMove={e => { if (start !== undefined) setDrag(e.clientX - start); }}
        onPointerCancel={() => { start = undefined; setDrag(0); }}
        onPointerUp={() => { if (Math.abs(drag()) >= 16) dismiss(); start = undefined; setDrag(0); }}
        onClick={() => setOpen(!open())}>
        <Show when={!open()} fallback={<Icon name="x-lg" />}><img src="/static/img/coffee-cup.svg" width="36" height="36" alt="" /></Show>
      </button>
      <button type="button" class="support-remove rounded-circle" aria-label="Remove Buy Me a Coffee button" onClick={dismiss}>x</button>
      <Show when={open()}><iframe title="Buy Me a Coffee" src="https://www.buymeacoffee.com/widget/page/adnanmukhtar?description=Support%20me%20on%20Buy%20me%20a%20coffee!&amp;color=%235F7FFF" /></Show>
    </div>
  </Show>;
}
