// Also serialized into the server-rendered Study document. Keep this self-contained.
export function alignStudyHero(hero: HTMLElement) {
  const height = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().height || 0;
  const top = height(".unlocked-header") + height(".reader-section-nav") + height(".commentary-book-switcher") + 8;
  const delta = hero.getBoundingClientRect().top - top;
  if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
}

// Prevent native restoration from competing with the initial hero position.
export function positionInitialStudyHero(align: typeof alignStudyHero) {
  const hero = document.querySelector<HTMLElement>(".quran-study-passage .quran-study-hero");
  if (!hero || location.hash || Number.isFinite(history.state?.accountStudyY)) return;
  if (history.scrollRestoration === "auto") {
    history.scrollRestoration = "manual";
    window.addEventListener("pageshow", () => {
      requestAnimationFrame(() => { history.scrollRestoration = "auto"; });
    }, { once: true });
  }
  requestAnimationFrame(() => {
    // Arabic font metrics change the height of preceding subsections.
    void document.fonts.ready.then(() => {
      if (hero.isConnected && !location.hash && !window.scrollY) align(hero);
    });
  });
}
