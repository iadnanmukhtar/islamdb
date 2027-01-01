import type { Row } from "../../shared/data";

export function formatHeadingNumber(value: unknown) {
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function chapterNumber(h: Row) {
  return [h.h1, h.h2, h.h3, h.h4].slice(0, h.level).map(formatHeadingNumber);
}

export const headingNumber = (h: Row) => chapterNumber(h).join(".");
