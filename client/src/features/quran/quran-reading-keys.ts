import { onCleanup, onMount } from "solid-js";

export function useQuranReadingKeys() {
  onMount(() => {
    function turn(event: KeyboardEvent) {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
        event.target.closest("input, textarea, select, [role=textbox], [role=tablist], [role=menu]"))) return;
      if (document.querySelector("dialog[open], .offcanvas.show, .dropdown-menu.show, .reader-section-nav details[open], .ayah-marker-menu:popover-open")) return;

      const relation = event.key === "ArrowRight" ? "next" : "prev";
      const destination = document.querySelector<HTMLAnchorElement>(`.reading-dock a[rel="${relation}"]`);
      if (destination) {
        event.preventDefault();
        destination.click();
      }
    }
    window.addEventListener("keydown", turn);
    onCleanup(() => window.removeEventListener("keydown", turn));
  });
}
