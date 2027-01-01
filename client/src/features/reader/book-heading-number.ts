import { nativeHeadingPath } from "../../../../shared/hadith-toc/paths";
import type { Row } from "../../shared/data";

export function formatHeadingNumber(value: unknown) {
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function chapterNumber(h: Row) {
  return [h.h1, h.h2, h.h3, h.h4].slice(0, h.level).map(formatHeadingNumber);
}

export const nativeHeadingHref = (alias: string, h: Row) => nativeHeadingPath(alias, chapterNumber(h));

export const headingNumber = (h: Row) => chapterNumber(h).join(".");

export const headingDigits = (s: string) =>
  s.replace(/\d/g, c => String.fromCharCode(1632 + Number(c)));

export function numberedHeading(h: Row, arabic: boolean) {
  const part = chapterNumber(h).at(-1);
  const label = arabic ? (h.level === 1 ? "كتاب" : "باب")
    : h.level === 1 ? "Chapter" : h.level === 4 ? "Topic" : h.level === 3 ? "Subsection" : "Section";
  return !part || part === "NaN" ? label : label + " " + (arabic ? headingDigits(part) : part);
}
