import { memberTranslations } from "./translationAccess.js";
import { khattabAlias, defaultTranslationAlias } from "../../../shared/quran-translation.js";
import { dictionaryLinks } from "./dictionary.js";
import { dictionaryRevision } from "../../../shared/dictionary-key.js";
import quranTocSubdivisions from "./services/QuranTocSubdivisions.js";
import { cachedReader } from "../../http/readerCache.js";
import { HttpError, list, required, rows, type Page } from "../../db.js";
import { initialize } from "../study/studyGateway.js";
import { book } from "../library/books.js";
import { commentaryChapter, indexedPassageRows, missingPassageFilter, verseChapter } from "./indexedPassages.js";
import { verseFields } from "../reader/fields.js";

const passageFields =
  "c.id,c.surah,c.ayahFrom,c.ayahTo,c.passageNum,c.text,c.text_en,c.text_ur,c.footnotes,c.footnotes_en,c.footnotes_ur";
export function mushafCacheEntry(number: string): [unknown[], () => ReturnType<typeof buildMushaf>] {
  if (!/^\d+$/.test(number) || +number < 1 || +number > 604)
    throw new HttpError(416, "Mushaf page outside 1–604");
  return [["mushaf", Number(number)], () => buildMushaf(number)];
}
export async function mushaf(number: string) {
  return cachedReader(...mushafCacheEntry(number), dictionaryRevision);
}
async function buildMushaf(number: string) {
  const lines = await rows(
    "SELECT line_number,line_type,is_centered,first_word_id,last_word_id,surah_number FROM quran_mushaf_pages WHERE page_number=? ORDER BY line_number",
    [number],
  );
  required(lines[0]);
  const words = await rows(
    `SELECT w.*,v.id verseId,c.text,c.text_alt,c.meaning_en,c.lemma,c.root,d.dictionary_word FROM quran_mushaf_pages l JOIN quran_mushaf_words w
    ON w.global_word_id BETWEEN l.first_word_id AND l.last_word_id LEFT JOIN quran_corpus_words c ON c.id=w.corpus_word_id
    LEFT JOIN quran_dictionary_corpus d ON d.corpus_word_id=c.id
    LEFT JOIN books qb ON qb.alias='quran' LEFT JOIN hadiths v ON v.bookId=qb.id AND v.num=CONCAT(w.surah,':',w.ayah)
    WHERE l.page_number=? ORDER BY w.global_word_id`,
    [number],
  );
  await Promise.all([initialize(), dictionaryLinks(words)]);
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
  const lastAyah = await surahLength(+s);
  if (+end > lastAyah) throw new HttpError(416, "Ayah outside surah");
  if (alias || role === "compare") {
    const selected = alias ? await book(alias, role) : null;
    if (selected) {
      const members = (await commentaryChapter(selected.id, +s)).filter(row => row.first <= +end && row.last >= +start);
      const slice = members.slice(page.offset, page.offset + page.size);
      const passages = await indexedPassageRows("commentary", slice, missing => rows(
        `SELECT ${passageFields} FROM hadiths_commentary c WHERE c.bookId=? AND c.surah=? AND c.ayahFrom<=? AND c.ayahTo>=?${missingPassageFilter("c.id", missing)}
         ORDER BY c.ayahFrom,c.passageNum,c.id LIMIT ${page.size} OFFSET ${missing ? 0 : page.offset}`,
        [selected.id, s, end, start, ...(missing ?? [])]));
      const {alias,lang,shortName_en,name_en,authorShortName_en} = selected;
      const items = passages.map(({lastmod, ...row}) => ({...row,alias,lang,shortName_en,name_en,authorShortName_en}));
      return {book:selected,items,nextOffset:page.offset+page.size<members.length ? page.offset+page.size : null};
    }
    const result = await list(
      `SELECT ${passageFields},b.alias,b.lang,b.shortName_en,b.name_en,b.authorShortName_en FROM hadiths_commentary c JOIN books b ON b.id=c.bookId
      WHERE b.hidden=0 AND (b.type='trans' OR JSON_CONTAINS(b.properties,JSON_QUOTE('translation'),'$.quran.display_as') OR JSON_CONTAINS(b.properties,JSON_QUOTE('trans'),'$.quran.display_as'))
      AND (? OR b.alias<>?) AND c.surah=? AND c.ayahFrom<=? AND c.ayahTo>=?
      ORDER BY (b.alias=?) DESC,b.ordinal,c.ayahFrom,c.passageNum,c.id`,
      [Number(memberTranslations()), khattabAlias, s, end, start, defaultTranslationAlias],
      page,
    );
    return { book: selected, ...result };
  }
  const members = (await verseChapter(+s)).filter(row => row.first >= +start && row.first <= +end);
  const items = await indexedPassageRows("record", members.slice(page.offset,page.offset+page.size), missing => rows(
    `SELECT ${verseFields} FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.alias='quran' AND h.h1=?
    AND h.numInChapter BETWEEN ? AND ?${missingPassageFilter("h.id", missing)} ORDER BY h.numInChapter,h.ordinal,h.id
    LIMIT ${page.size} OFFSET ${missing ? 0 : page.offset}`,
    [s,start,end, ...(missing ?? [])]));
  return {items,nextOffset:page.offset+page.size<members.length ? page.offset+page.size : null,lastAyah};
}

export function surahLength(s: number) {
  return cachedReader(["quran-ayah-count", s], async () =>
    Number(required((await rows(
      "SELECT t.surah_ayahs n FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias='quran' AND t.level=1 AND t.h1=? LIMIT 1",
      [s],
    ))[0]).n));
}
