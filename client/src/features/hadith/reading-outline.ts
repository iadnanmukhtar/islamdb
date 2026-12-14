import { readerApiKey } from "../../shared/api-path";
import { load, type Row } from "../../shared/data";

export function readingOutline(page: Row, chapter?: number) {
  const base = page.outlineBase || "/reader/hadith/" + encodeURIComponent(page.book.alias) + "/outline";
  return load(readerApiKey(base) + (chapter == null ? "" : "/" + chapter));
}
