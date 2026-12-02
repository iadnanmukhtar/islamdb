import { createContext, createSignal, createUniqueId, onCleanup, Show, useContext, type JSX } from "solid-js";
import { accountEditMode, signedInUser } from "../account/google-sign-in";

const MenuContext = createContext<() => void>();
export const useActionMenu = () => useContext(MenuContext);

export function ActionMenu(p: { label: string; edge?: boolean; children: JSX.Element }) {
  const id = createUniqueId();
  const [open, setOpen] = createSignal(false);
  let trigger!: HTMLButtonElement;
  let list!: HTMLSpanElement;
  function position() {
    const rect = trigger.getBoundingClientRect();
    const height = list.offsetHeight;
    const below = window.innerHeight - rect.bottom - 8;
    const top = below >= height || below >= rect.top ? rect.bottom + 3 : rect.top - height - 3;
    list.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + "px";
    list.style.left = Math.max(8, Math.min(rect.right - list.offsetWidth, document.documentElement.clientWidth - list.offsetWidth - 8)) + "px";
  }
  function close() {
    list.hidePopover();
    trigger.focus({ preventScroll: true });
  }
  function track(active: boolean) {
    setOpen(active);
    if (active) {
      position();
      window.addEventListener("scroll", position, true);
      window.addEventListener("resize", position);
    } else {
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    }
  }
  if (typeof window !== "undefined") onCleanup(() => track(false));
  return <Show when={typeof window !== "undefined" && signedInUser()?.admin && accountEditMode()}>
    <span class="admin-action-menu content-editor" classList={{"admin-action-edge": p.edge}} dir="ltr" lang="en">
      <button ref={trigger} type="button" class="content-editor-trigger admin-action-toggle" title={p.label}
        aria-label={p.label} aria-controls={id} aria-expanded={open()} popovertarget={id}>
        <i class="bi bi-menu-button" aria-hidden="true"/>
      </button>
      <span id={id} ref={list} popover="auto" role="group" aria-label={p.label} class="admin-action-list"
        onToggle={e => track(e.currentTarget.matches(":popover-open"))}
        onKeyDown={e => {
          if (!["ArrowDown","ArrowUp","Home","End"].includes(e.key)) return;
          const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
          if (!buttons.length) return;
          const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
          const i = e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1 : (current + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
          e.preventDefault();
          buttons[i].focus();
        }}>
        <MenuContext.Provider value={close}>{p.children}</MenuContext.Provider>
      </span>
    </span>
  </Show>;
}
