import { Show, type JSX } from "solid-js";

export function BookContentsHeading(p: { title: string; arabic: string; indicator?: JSX.Element }) {
  return <header class="ux-page-heading ux-book-heading">
    <h1 class="ux-page-title">{p.title} {p.indicator}</h1>
    <p class="toc-arabic-title" lang="ar" dir="rtl">{p.arabic}</p>
  </header>;
}

const sizeLabels: Record<string, string> = { sm: "Small", md: "Medium", lg: "Large" };
export function bookSizeLabel(size: string, unit: string) {
  return sizeLabels[size] && sizeLabels[size] + " " + unit;
}

export function BookSizeIndicator(p: { size: string; unit: string }) {
  return <Show when={bookSizeLabel(p.size, p.unit)}>{label => (
    <span class={"hadith-size-indicator hadith-size-indicator-" + p.size} role="img"
      title={label()} aria-label={label()} />
  )}</Show>;
}
