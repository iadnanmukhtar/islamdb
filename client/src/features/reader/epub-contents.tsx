import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { Icon } from "../../shared/icon";
import type { EpubHeading } from "./epub-publication";

// Several ayah ranges can open one tafsir entry. Prefer the reader's choice
// when it is available, otherwise highlight the first matching range.
function currentPath(headings: EpubHeading[], index: number, selection?: EpubHeading) {
  const path: EpubHeading[] = [];
  while (headings.length) {
    const chosen = selection?.index === index
      ? headings.find(h => h === selection || h.children.includes(selection)) : undefined;
    const item = chosen ?? headings.find(h => h.index === index) ?? headings.findLast(h => h.index < index);
    if (!item) break;
    path.push(item);
    headings = item.children;
  }
  return path;
}

export function EpubContents(p: {
  chapters: EpubHeading[];
  index: number;
  selection?: EpubHeading;
  select: (heading: EpubHeading) => void;
}) {
  const path = currentPath(p.chapters, p.index, p.selection);
  let list!: HTMLOListElement;
  onMount(() => {
    const frame = requestAnimationFrame(() => {
      const active = list.querySelector<HTMLElement>('[aria-current="location"]');
      const drawer = list.closest("dialog");
      if (active && drawer && active.getBoundingClientRect().bottom > drawer.getBoundingClientRect().bottom)
        drawer.scrollTop = active.offsetTop - drawer.clientHeight / 2;
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  function rows(headings: EpubHeading[], level: number) {
    return <For each={headings}>{item => {
      const [expanded, setExpanded] = createSignal(path.includes(item));
      const branch = item.children.length > 0;
      const current = () => path.includes(item) && (item === path.at(-1) || !expanded());
      return <li data-level={level}>
        <div class="epub-outline-row">
          <Show when={branch}>
            <button class="toc-expand-btn" aria-expanded={expanded()}
              aria-label={(expanded() ? "Collapse " : "Expand ") + item.title}
              onClick={() => setExpanded(v => !v)}>
              <Icon name={expanded() ? "chevron-down" : "chevron-right"}/>
            </button>
          </Show>
          <button class={level === 1 ? "epub-chapter" : "epub-section"}
            aria-current={current() ? "location" : undefined} onClick={() => p.select(item)}>
            <Show when={item.range}><span>{item.range} </span></Show>
            <bdi>{item.title}</bdi>
          </button>
        </div>
        <Show when={branch && expanded()}><ol>{rows(item.children, level + 1)}</ol></Show>
      </li>;
    }}</For>;
  }
  return <ol ref={list} class="epub-outline">{rows(p.chapters, 1)}</ol>;
}
