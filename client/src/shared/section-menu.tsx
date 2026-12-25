import { createEffect, onCleanup, onMount, type JSX } from "solid-js";
import { Icon } from "./icon";

export function SectionMenu(p: {
  label: string;
  current: string;
  activeId: string | number;
  tools?: JSX.Element;
  children: JSX.Element;
}) {
  let menu!: HTMLDetailsElement;
  let menuList!: HTMLDivElement;
  function revealMenuSelection() {
    const row = menuList.querySelector('[aria-current]');
    if (!row || !menu.open) return;
    const bounds = row.getBoundingClientRect(), panel = menuList.getBoundingClientRect();
    if (bounds.top < panel.top || bounds.bottom > panel.bottom)
      menuList.scrollTop += bounds.top - panel.top - (panel.height - bounds.height) / 2;
  }
  createEffect(() => {
    void p.activeId;
    if (menu?.open) queueMicrotask(revealMenuSelection);
  });
  onMount(() => {
    const closeMenuOutside = (e: Event) => {
      if (menu.open && e.target instanceof Node && !menu.contains(e.target)) menu.open = false;
    };
    document.addEventListener("pointerdown", closeMenuOutside);
    document.addEventListener("focusin", closeMenuOutside);
    onCleanup(() => {
      document.removeEventListener("pointerdown", closeMenuOutside);
      document.removeEventListener("focusin", closeMenuOutside);
    });
  });
  return (
    <details ref={menu} onToggle={revealMenuSelection} onKeyDown={e => {
      if (e.key === "Escape" && menu.open) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    }}>
      <summary>
        <span class="chapter-headings-label">{p.label}</span>
        <span class="chapter-headings-current" dir="auto" title={p.current}>{p.current}</span>
        <Icon name="chevron-down" />
      </summary>
      <div class="chapter-headings-panel">
        {p.tools}
        <div class="chapter-headings-list" ref={menuList} onClick={e => {
          if ((e.target as Element).closest("a[href]")) menu.open = false;
        }}>
          {p.children}
        </div>
      </div>
    </details>
  );
}
