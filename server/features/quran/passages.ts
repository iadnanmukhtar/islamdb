import quranTocSubdivisions from "./services/QuranTocSubdivisions.js";
import { cachedReader } from "../../http/readerCache.js";
import { HttpError, list, required, rows, type Page } from "../../db.js";
import { initialize } from "../study/studyGateway.js";
import { book } from "../library/books.js";
import { textFields } from "../reader/fields.js";

const passageFields =
  "c.id,c.surah,c.ayahFrom,c.ayahTo,c.passageNum,c.text,c.text_en,c.text_ur,c.footnotes,c.footnotes_en,c.footnotes_ur";
export async function mushaf(number: string) {
  if (!/^\d+$/.test(number) || +number < 1 || +number > 604)
    throw new HttpError(416, "Mushaf page outside 1–604");
  return cachedReader(["mushaf", Number(number)], () => buildMushaf(number));
}
async function buildMushaf(number: string) {
  const lines = await rows(
    "SELECT line_number,line_type,is_centered,first_word_id,last_word_id,surah_number FROM quran_mushaf_pages WHERE page_number=? ORDER BY line_number",
    [number],
  );
  required(lines[0]);
  const words = await rows(
    `SELECT w.*,v.id verseId,c.text,c.text_alt,c.meaning_en,c.lemma,c.root FROM quran_mushaf_pages l JOIN quran_mushaf_words w
    ON w.global_word_id BETWEEN l.first_word_id AND l.last_word_id LEFT JOIN quran_corpus_words c ON c.id=w.corpus_word_id
    LEFT JOIN books qb ON qb.alias='quran' LEFT JOIN hadiths v ON v.bookId=qb.id AND v.num=CONCAT(w.surah,':',w.ayah)
    WHERE l.page_number=? ORDER BY w.global_word_id`,
    [number],
  );
  await initialize();
  const divisions = quranTocSubdivisions;
  const [sections, subsections, juz] = await Promise.all([
    divisions.quranSectionRangesBySurah(), divisions.quranSubsectionRangesBySurah(), divisions.juzRows(),
  ]);
  const tones: Record<string, {start:number;end:number;tone:number}[]> = divisions.mushafPassageTonesBySurah(sections, subsections);
  const references = new Set(words.map(w => w.surah + ":" + w.ayah));
  for (const word of words) {
    word.passageTone = tones[word.surah]?.find((r:{start:number;end:number}) => word.ayah >= r.start && word.ayah <= r.end)?.tone || 0;
  }
  for (const division of juz) {
    const start = division.visual_start || division.start;
    if (!references.has(start)) continue;
    const count = Math.max(1, String(division.title || "").trim().split(/\s+/).length);
    words.filter(w => !w.is_ayah_marker && w.surah + ":" + w.ayah === start)
      .slice(0,count).forEach((w,index) => { w.juzStart = division.num; w.juzFirst = index === 0; });
  }
  return { page: +number, lines, words };
}
export async function passage(
  s: string,
  start: string,
  end: string,
  page: Page,
  alias?: string,
  role?: string,
) {
  if (+s < 1 || +s > 114 || +start > +end || (+start === 0 && +s !== 1))
    throw new HttpError(416, "Invalid Quran range");
  const meta = required(
    (
      await rows(
        "SELECT t.surah_ayahs n FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias='quran' AND t.level=1 AND t.h1=? LIMIT 1",
        [s],
      )
    )[0],
  );
  if (+end > Number(meta.n)) throw new HttpError(416, "Ayah outside surah");
  if (alias || role === "compare") {
    const selected = alias ? await book(alias, role) : null;
    const result = await list(
      `SELECT ${passageFields},b.alias,b.lang,b.shortName_en,b.name_en,b.authorShortName_en FROM hadiths_commentary c JOIN books b ON b.id=c.bookId
      WHERE b.hidden=0 AND ${selected ? "c.bookId=?" : "(b.type='trans' OR JSON_CONTAINS(b.properties,JSON_QUOTE('translation'),'$.quran.display_as') OR JSON_CONTAINS(b.properties,JSON_QUOTE('trans'),'$.quran.display_as'))"}
      AND c.surah=? AND c.ayahFrom<=? AND c.ayahTo>=? ORDER BY b.ordinal,c.ayahFrom,c.passageNum,c.id`,
      [...(selected ? [selected.id] : []), s, end, start],
      page,
    );
    return { book: selected, ...result };
  }
  const verses = await list(
    `SELECT ${textFields},h.body_ar_alt FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.alias='quran' AND h.h1=?
    AND h.numInChapter BETWEEN ? AND ? ORDER BY h.numInChapter,h.ordinal,h.id`,
    [s, start, end],
    page,
  );
  return { ...verses, lastAyah: Number(meta.n) };
}
