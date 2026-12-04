/** Keep the opening line readable when playback moves beyond the visible text. */
export function revealRecitedAyah(target: Element, extraHeaders: (Element | null | undefined)[] = []) {
  const header = document.querySelector(".unlocked-header");
  const top = [header, ...extraHeaders].reduce<number>(
    (height, element) => height + (element?.getBoundingClientRect().height || 0), 12,
  );
  let bottom = innerHeight - 12;
  for (const bar of document.querySelectorAll(".reading-dock, .quran-mushaf-marquee")) {
    const bounds = bar.getBoundingClientRect();
    if (bounds.height) bottom = Math.min(bottom, bounds.top - 12);
  }
  const rect = target.getBoundingClientRect();
  if (rect.top < top || Math.min(rect.bottom, rect.top + bottom - top) > bottom)
    window.scrollBy({ top: rect.top - top, behavior: "instant" });
}
