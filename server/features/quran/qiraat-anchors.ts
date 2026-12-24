import { rows } from "../../db.js";
import type { Anchor } from "./qiraat-index.js";

// The reader and the offline review must agree on split Mushaf words.
export async function qiraatAnchors(first: number, last: number) {
  const corpus = await rows(`SELECT l.page_number page, w.surah,w.ayah,w.word,
      COALESCE(w.source_text,c.text) text,c.text_alt alt
      FROM quran_mushaf_pages l JOIN quran_mushaf_words w
      ON w.global_word_id BETWEEN l.first_word_id AND l.last_word_id
      LEFT JOIN quran_corpus_words c ON c.id=w.corpus_word_id
      WHERE l.page_number BETWEEN ? AND ? AND w.is_ayah_marker=0 ORDER BY w.global_word_id`, [first,last]);
  const pages = new Map<number, Anchor[]>();
  for (const word of corpus) {
    const page = Number(word.page);
    if (!pages.has(page)) pages.set(page, []);
    pages.get(page)!.push({
      ref: [word.surah, word.ayah, word.word].join(":"),
      text: word.text, alt: word.alt,
    });
  }
  return pages;
}
