import { onCleanup, onMount } from "solid-js";

export function followCurrentHeading(list: HTMLElement) {
  onMount(() => {
    function revealCurrent() {
      const link = list.querySelector('[aria-current="location"],[aria-current="page"]');
      if (!link || !list.clientHeight || list.scrollHeight <= list.clientHeight) return;
      const row = link.getBoundingClientRect(), bounds = list.getBoundingClientRect();
      if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
      else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
    }
    revealCurrent();
    const observer = new MutationObserver(revealCurrent);
    observer.observe(list, {attributes:true,attributeFilter:["aria-current"],childList:true,subtree:true});
    const resize = new ResizeObserver(revealCurrent);
    resize.observe(list);
    onCleanup(() => {observer.disconnect();resize.disconnect();});
  });
}
