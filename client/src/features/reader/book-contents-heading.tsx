import type { Row } from "../../shared/data";
import { InlineText } from "../admin/inline-text";
import { Show, type JSX } from "solid-js";

// Sharḥ contents use the short name as the heading and keep the longer name in details.
export const bookHeadingField = (book: Row) => book.type === "sharh" ? "shortName" : "name";

export function BookContentsHeading(p: { book: Row; title: string; arabic: string; indicator?: JSX.Element }) {
  return <header class="ux-page-heading ux-book-heading">
    <h1 class="ux-page-title">
      <InlineText kind="book" id={p.book.id} field={bookHeadingField(p.book) + "_en"} label="Edit English TOC title">{p.title}</InlineText> {p.indicator}
    </h1>
    <p class="toc-arabic-title" lang="ar" dir="rtl">
      <InlineText kind="book" id={p.book.id} field={bookHeadingField(p.book)} label="Edit Arabic TOC title">{p.arabic}</InlineText>
    </p>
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
