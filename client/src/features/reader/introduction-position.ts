// A language or size change reflows every article above the current one.
export function keepIntroductionPosition(anchor: HTMLElement | null, change: () => void) {
  if (!anchor) return change();
  const top = anchor.getBoundingClientRect().top;
  change();
  const delta = anchor.getBoundingClientRect().top - top;
  if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
}

export function introductionArticle(url = location.pathname) {
  return document.querySelector<HTMLElement>(`main.book-introduction [data-article-url="${CSS.escape(url)}"]`);
}

// A landscape phone can have less than one header's height above the usual
// reading line. A heading reached via scrollIntoView still needs to be active.
export function introductionReadingLine(article?: HTMLElement | null) {
  const margin = article && parseFloat(getComputedStyle(article).scrollMarginTop);
  return Math.max(innerHeight * 0.3, (margin || 0) + 1);
}

export function introductionReadingAnchor() {
  const article = introductionArticle();
  if (!article || article.getBoundingClientRect().top >= 0) return article;
  const line = introductionReadingLine(article);
  for (const block of article.querySelectorAll<HTMLElement>(".passage-columns :is(p,li,h2,h3,h4)")) {
    const bounds = block.getBoundingClientRect();
    if (bounds.top <= line && bounds.bottom > line) return block;
  }
  return article;
}
