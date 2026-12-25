import { load } from "cheerio";
import type { SurahMetadata } from "../../../shared/reading-catalog.js";
import { sourceRecords } from "../quran/quranpedia.js";
import { introductionPath } from "../../../shared/book-path.js";
import { rows } from "../../db.js";
import { authoredIntroduction } from "../search/sources.js";
import { search } from "../search/searchService.js";


export async function surahIntroduction(args: Record<string, any>, base: string) {
  if (args.query !== undefined) return searchSurahIntroductions(args, base);
  const { surah, offset = 0, limit = 6000 } = args;
  const info = (await sourceRecords<SurahMetadata>("surahs", String(surah)))[surah];
  if (!info) throw new Error("Unknown surah.");
  const [row] = await rows(
    `SELECT t.title,t.title_en,t.intro,t.intro_en FROM toc t JOIN books b ON b.id=t.bookId
     WHERE b.alias='quran' AND b.hidden=0 AND ${authoredIntroduction} AND t.h2=?`, [surah]);
  if (!row) throw new Error("Surah introduction unavailable.");
  const length = Math.max(row.intro?.length ?? 0, row.intro_en?.length ?? 0);
  if (offset >= length) throw new Error("Offset exceeds introduction length.");
  const end = offset + limit;
  return {
    surah, url: base + introductionPath("/quran", surah),
    title_arabic: row.title || null, title_english: row.title_en || null,
    revelation: info.type === "مكية" ? "Makki" : "Madani",
    revelation_order: info.order, ayahs: info.ayahs, words: info.words,
    introduction_arabic: row.intro?.slice(offset, end) || null,
    introduction_english: row.intro_en?.slice(offset, end) || null,
    offset, next_offset: end < length ? end : null,
  };
}

async function searchSurahIntroductions(args: Record<string, any>, base: string) {
  const { query, limit = 10, offset = 0 } = args;
  const results = await search(query, { book: "quran", corpus: "intro" }, { size: limit, offset });
  return {
    query, offset, next_offset: results.nextOffset,
    results: results.items.map(hit => {
      const match = hit.url.match(/^\/quran\/(\d+)\/introduction$/);
      if (!match) throw new Error("Unexpected Quran introduction URL.");
      return { surah: Number(match[1]), title: hit.title, url: base + hit.url,
        excerpt: load(hit.snippet, null, false).text() };
    }),
  };
}
