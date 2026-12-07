import {load, type Row} from "../../shared/data";

export function readingOutline(page: Row, chapter?: number) {
  const base = page.outlineBase || "/reader/hadith/" + encodeURIComponent(page.book.alias) + "/outline";
  return load(base + (chapter == null ? "" : "/" + chapter));
}
