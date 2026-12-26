import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import type { EpubSection, openPublication, Passage } from "./epub-publication";

export type ScrollPosition = {entry:Passage; progress:number; heading:number};

export function EpubScroll(p:{
  book:Awaited<ReturnType<typeof openPublication>>;
  first:EpubSection;
  index:number;
  leaf:number;
  progress:number;
  update:(position:ScrollPosition) => void;
}) {
  let viewport!: HTMLDivElement;
  const [sections, setSections] = createSignal([p.first]);
  const [failed, setFailed] = createSignal(false);
  const rows: {element:HTMLElement; entry:Passage}[] = [];
  let loading = false, disposed = false, ready = false;
  let frame = 0;
  let anchor: {index:number; progress:number} | undefined;
  function heightAt(i:number) {
    const el = rows[i].element;
    // Parallel translations share one bookmark even when stacked on a phone.
    const last = el.parentElement!.lastElementChild!;
    return (rows[i+1]?.element.parentElement === el.parentElement ? el : last)
      .getBoundingClientRect().bottom - el.getBoundingClientRect().top;
  }
  const top = (element:Element) => element.getBoundingClientRect().top - viewport.getBoundingClientRect().top;

  async function append() {
    const page = p.book.pages[sections().at(-1)!.end];
    if (!page || loading || failed()) return;
    loading = true;
    try {
      const next = await p.book.section(page.section);
      if (!disposed) setSections(list => [...list,next]);
    } catch {
      if (!disposed) setFailed(true);
    } finally {
      loading = false;
      if (!disposed) schedule();
    }
  }

  function measure() {
    if (!ready || disposed) return;
    const {scrollHeight,scrollTop,clientHeight} = viewport;
    if (scrollHeight - scrollTop < 2 * clientHeight) void append();
    // Entries are in reading order. Avoid walking the entire book on every scroll.
    let lo = 0, hi = rows.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (top(rows[mid].element) <= 2) lo = mid;
      else hi = mid;
    }
    const {element,entry} = rows[lo];
    const height = heightAt(lo);
    const progress = Math.max(0,Math.min(9999, Math.round(-top(element) * 10000 / Math.max(1,height))));
    anchor = {index:lo,progress};
    const group = Array.from(element.querySelectorAll(".epub-subpassage")).findLast(node => top(node) <= 24);
    const requested = p.book.pages[p.index];
    const id = group?.querySelector(".epub-verse[id], span[id]")?.id;
    const heading = group && group.contains(document.getElementById(requested.id))
      ? requested.index : p.book.indices.get(id || "") ?? entry.index;
    p.update({entry,progress,heading});
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(measure);
  }
  onMount(() => {
    const observer = new ResizeObserver(() => {
      if (anchor) {
        const {index,progress} = anchor;
        viewport.scrollTop += top(rows[index].element) + heightAt(index) * progress / 10000;
      }
      schedule();
    });
    observer.observe(viewport);
    observer.observe(viewport.firstElementChild!);
    onCleanup(() => {
      disposed = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
    });
    requestAnimationFrame(async () => {
      await document.fonts.ready;
      if (disposed) return;
      const i = Math.max(0,rows.findLastIndex(row => row.entry.index <= p.index));
      const {element,entry} = rows[i];
      const anchor = entry.index !== p.index && document.getElementById(p.book.pages[p.index].id);
      const target = anchor && element.contains(anchor) ? anchor.closest(".epub-subpassage") || anchor : element;
      const height = heightAt(i);
      const delta = p.progress ? height * p.progress / 10000 : p.leaf * viewport.clientHeight;
      const destination = top(target) + Math.min(delta,Math.max(0,height-1));
      if (destination + viewport.clientHeight > viewport.scrollHeight) await append();
      if (disposed) return;
      viewport.scrollTop = destination;
      ready = true;
      measure();
    });
  });
  return <div class="epub-viewport epub-scroll" ref={viewport} onScroll={schedule} tabindex="0">
    <For each={sections()}>{section =>
      <div class="epub-flow" dir={section.rtl ? "rtl" : "ltr"} innerHTML={section.flows.join("")}
        ref={flow => queueMicrotask(() => {
          if (!disposed) section.entries.forEach((entry,i) => rows.push({entry,element:flow.children[i] as HTMLElement}));
        })}/>
    }</For>
    <Show when={failed()}>
      <p role="alert">Unable to load the next section. <button onClick={() => {setFailed(false); void append();}}>Retry</button></p>
    </Show>
  </div>;
}
