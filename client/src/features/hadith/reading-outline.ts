import { isServer } from "solid-js/web";
import {auth, load, type Row} from "../../shared/data";

export function readingOutline(page: Row, chapter?: number) {
  // Signed-in readers can refresh a mounted rail independently after an edit.
  if (page.rail && (isServer || !auth())) {
    if (chapter == null) return Promise.resolve({ items: page.rail.chapters });
    if (chapter === Number(page.heading.h1)) return Promise.resolve({ items: page.rail.sections });
  }
  const base = page.outlineBase || "/reader/hadith/" + encodeURIComponent(page.book.alias) + "/outline";
  return load(base + (chapter == null ? "" : "/" + chapter));
}
