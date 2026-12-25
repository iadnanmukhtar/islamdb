import { onCleanup, onMount, type JSX } from "solid-js";
import { Icon } from "./icon";
import "./overflow-menu.css";

// A feed can mount many menus. One capture listener handles outside presses
// even before the browser dispatches the asynchronous details toggle event.
function dismissOutside(event: PointerEvent) {
  const path = event.composedPath();
  for (const menu of document.querySelectorAll<HTMLDetailsElement>("details.ux-overflow-menu[open]")) {
    if (!path.includes(menu)) menu.open = false;
  }
}

let mounted = 0;

export function OverflowMenu(p: {
  label: string;
  toolbar?: boolean;
  trigger?: JSX.Element;
  children: JSX.Element;
}) {
  let menu!: HTMLDetailsElement, trigger!: HTMLElement, panel!: HTMLDivElement;
  function close() {
    menu.open = false;
    trigger.focus();
  }
  function position() {
    panel.style.removeProperty("--menu-shift");
    const rect = panel.getBoundingClientRect();
    const right = document.documentElement.clientWidth - 8;
    const shift = Math.max(8 - rect.left, Math.min(0, right - rect.right));
    panel.style.setProperty("--menu-shift", shift + "px");
  }
  onMount(() => {
    if (++mounted === 1) document.addEventListener("pointerdown", dismissOutside, true);
    onCleanup(() => {
      if (--mounted === 0) document.removeEventListener("pointerdown", dismissOutside, true);
      window.removeEventListener("resize", position);
    });
  });
  return <details ref={menu} class="ux-overflow-menu" classList={{"ux-overflow-toolbar":p.toolbar}}
    name="ux-overflow-menu" onToggle={() => {
      if (!menu.open) return window.removeEventListener("resize", position);
      position();
      window.addEventListener("resize", position);
    }}
    onFocusOut={e => {
      if (e.relatedTarget instanceof Node && !menu.contains(e.relatedTarget)) menu.open = false;
    }}
    onKeyDown={e => {
      if (e.key === "Escape" && menu.open) { e.preventDefault(); e.stopPropagation(); close(); }
    }}>
    <summary ref={trigger} aria-label={p.label} title={p.label}>{p.trigger ?? <Icon name="three-dots" />}</summary>
    <div ref={panel} on:click={e => {
      if (e.target instanceof Element && e.target.closest("button:enabled,a[href]")) close();
    }}>{p.children}</div>
  </details>;
}
