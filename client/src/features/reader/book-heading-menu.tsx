import { For, Show, createEffect, onMount, onCleanup, type JSX } from "solid-js";
import { Icon } from "../../shared/icon";
import type { Row } from "../../shared/data";
import { chapterNumber, headingLabel as label } from "./book-headings";

// The Quran mode bar and narrow layouts change the available reading area.
export function positionHeadingMenu(bar: HTMLElement) {
  onMount(() => {
    const header = document.querySelector(".unlocked-header");
    if (!header) return;
    const reader = bar.nextElementSibling as HTMLElement | null;
    const place = () => {
      const height = header.getBoundingClientRect().height;
      bar.style.top = height + "px";
      reader?.style.setProperty("--reading-start", height + bar.getBoundingClientRect().height + "px");
    };
    const observer = new ResizeObserver(place);
    observer.observe(header);
    observer.observe(bar);
    place();
    onCleanup(() => {
      observer.disconnect();
      reader?.style.removeProperty("--reading-start");
    });
  });
}

export function ReaderSectionsMenu(p: {
  navRef?: (element: HTMLElement) => void;
  label: string;
  name: string;
  current: string;
  activeId: string | number;
  tools?: JSX.Element;
  children: JSX.Element;
}) {
  let menu!: HTMLDetailsElement;
  let menuList!: HTMLDivElement;
  function revealMenuSelection() {
    const row = menuList.querySelector('[aria-current="location"]');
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
    <nav ref={element => p.navRef?.(element)} class="reader-section-nav chapter-sections" aria-label={p.name}>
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
    </nav>
  );
}

export function BookHeadingMenu(p: {navRef?: (element: HTMLElement) => void; current: string; activeId: number; items: Row[]; href:(h:Row)=>string; reference?: (heading: Row) => string; tools?:JSX.Element; loading?:boolean; canOpen?: (heading: Row) => boolean}) {
  const canOpen = (h: Row) => p.canOpen ? p.canOpen(h) : !!h.start || h.level === 3;
  return (
      <ReaderSectionsMenu
        navRef={p.navRef}
        label="Headings"
        name="Book navigation"
        current={p.current}
        activeId={p.activeId}
        tools={p.tools}
      >
        <table><tbody>
          <For each={p.items} fallback={<Show when={p.loading}>
            <tr><td colSpan={3} role="status">Loading headings…</td></tr>
          </Show>}>{h => (
            <tr aria-current={Number(h.id) === p.activeId ? "location" : undefined}>
              <td>{h.start}</td>
              <td>
                <Show when={canOpen(h)} fallback={h.title_en || h.title || label(h)}>
                  <a href={p.href(h)}>
                    {p.reference ? p.reference(h) : "§" + chapterNumber(h).join(".")} {h.title_en || label(h)}{h.count != null && " (" + h.count + ")"}
                  </a>
                </Show>
              </td>
              <td lang="ar" dir="rtl">
                <Show when={canOpen(h) && h.title} fallback={h.title}>
                  <a href={p.href(h)}>{h.title}</a>
                </Show>
              </td>
            </tr>
          )}</For>
        </tbody></table>
      </ReaderSectionsMenu>
  );
}
