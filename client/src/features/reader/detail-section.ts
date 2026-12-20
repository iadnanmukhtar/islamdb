import { createSignal, onCleanup, onMount } from "solid-js";

export function createDetailSection(selector: string, initial: string) {
  const [active, setActive] = createSignal(initial);
  onMount(() => {
    let frame = 0;
    function update() {
      frame = 0;
      const targets = document.querySelectorAll<HTMLElement>(selector);
      let current = initial;
      for (const target of targets) {
        if (target.getBoundingClientRect().top > 150) break;
        current = target.id;
      }
      // A short final section can reach the bottom of the page before its top reaches the sticky bar.
      if (destination && Array.from(targets).includes(destination)) {
        const bounds = destination.getBoundingClientRect();
        if (bounds.top < innerHeight && bounds.bottom > 150)
          current = destination.id;
      }
      setActive(current);
    }
    function scroll() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    // Async sections can grow above a section after the browser follows its anchor.
    let destination: HTMLElement | null = null;
    const trackFragment = (hash: string) => {
      destination = document.getElementById(hash.slice(1));
      if (!destination?.closest("#reading")) destination = null;
      scroll();
    };
    const followFragment = () => trackFragment(location.hash);
    const releaseFragment = (event: Event) => {
      // Reopening the menu while an anchor scrolls should keep its destination highlighted.
      if (
        event.target instanceof Element &&
        event.target.closest(".reader-section-nav")
      )
        return;
      destination = null;
    };
    const followLink = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>(
        'a[href^="#"]',
      );
      if (link) trackFragment(link.hash);
    };
    const resize = new ResizeObserver(() => {
      destination?.scrollIntoView({ block: "start", behavior: "instant" });
      scroll();
    });
    document
      .querySelectorAll("#reading, " + selector)
      .forEach((section) => resize.observe(section));
    followFragment();
    update();
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("hashchange", followFragment);
    document.addEventListener("click", followLink);
    for (const type of ["wheel", "pointerdown", "keydown"])
      window.addEventListener(type, releaseFragment, { passive: true });
    onCleanup(() => {
      resize.disconnect();
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("hashchange", followFragment);
      document.removeEventListener("click", followLink);
      for (const type of ["wheel", "pointerdown", "keydown"])
        window.removeEventListener(type, releaseFragment);
      cancelAnimationFrame(frame);
    });
  });
  return active;
}
