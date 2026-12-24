import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";
import type { RowDataPacket } from "mysql2/promise";
import { validatePassages, type PassageHeading } from "../../../shared/quran-passages.js";
import { required, rows } from "../../db.js";
import { headingFields } from "../reader/fields.js";

// Children can share an ordinal with their parent. IDs do not encode reader order.
export const quranHeadingOrder = "t.h1,t.h2,t.level,t.h3,t.ordinal,t.id";
export const passageResponseVersion = "quran-passage-ranges-v2";

export function passageHeading(row: RowDataPacket): PassageHeading {
  return {
    id: String(row.id), level: row.level, title: row.title ?? "", title_en: row.title_en ?? "",
    start: Number(String(row.start).split(":")[1]), end: Number(String(row.end).split(":")[1]),
  };
}

export function passageBounds(surah: number) {
  return { first: surah === 1 ? 0 : 1, last: CANONICAL_AYAH_COUNTS[surah - 1] };
}

// Study counts the opening invocation at 1:0 as record one.
const chapterOffsets = CANONICAL_AYAH_COUNTS.map((_, i) =>
  CANONICAL_AYAH_COUNTS.slice(0, i).reduce((n, count) => n + count, 1));

export function passageOrdinal(surah: number, ayah: number) {
  return chapterOffsets[surah - 1] + ayah;
}

export function validateStoredPassages(records: RowDataPacket[], surah: number): string {
  const { first, last } = passageBounds(surah);
  const [chapter, ...headings] = records;
  if (chapter?.level !== 1 || chapter.surah_ayahs !== last ||
      chapter.start !== surah + ":" + first || chapter.end !== surah + ":" + last)
    return "Invalid surah boundaries.";
  const error = validatePassages(headings.map(passageHeading), first, last);
  if (error) return error;
  let h2 = 0, h3 = 0;
  for (const row of records) {
    if (row.level === 2) { h2++; h3 = 0; }
    if (row.level === 3) h3++;
    const { start, end } = passageHeading(row);
    // The imported opening chapter can also sort at the first numbered ayah.
    const opening = surah === 1 && row.level === 1 && Number(row.start0) === 1.001;
    if (Number(row.h1) !== surah || Number(row.h2) !== h2 || Number(row.h3) !== h3 ||
        row.start !== surah + ":" + start || row.end !== surah + ":" + end ||
        row.count !== end - start + 1 || (!opening && Math.round(Number(row.start0) * 1000) !== surah * 1000 + start) ||
        Math.round(Number(row.end0) * 1000) !== surah * 1000 + end)
      return "Incorrect heading numbers or references at " + row.start + ".";
  }
  return "";
}

const studyFields = `${headingFields},t.surah_ayahs,t.surah_revelation revelation`;
const studySource = `FROM toc t JOIN books b ON b.id=t.bookId
  WHERE b.alias='quran' AND t.quran_subdivision IS NULL AND t.level IN (1,2,3)`;

export function quranHeadings(surah: number) {
  return rows(
    `SELECT ${studyFields} ${studySource} AND t.h1=? ORDER BY ${quranHeadingOrder}`,
    [surah],
  );
}

export async function studyOutline(surah: number) {
  // Read both links and the outline in one snapshot. A concurrent save can
  // change the previous surah's final passage and this outline together.
  const records = await rows(
    `SELECT ${studyFields},CASE WHEN t.h1<>? THEN
      (SELECT MAX(s.h2) FROM toc s WHERE s.bookId=t.bookId AND s.h1=t.h1 AND s.level=2 AND s.quran_subdivision IS NULL)
      END lastSection ${studySource}
      AND (t.h1=? OR (t.level=1 AND t.h1 BETWEEN 1 AND 114 AND t.h1 IN (?,?)))
      ORDER BY ${quranHeadingOrder}`,
    [surah, surah, surah - 1, surah + 1],
  );
  const headings = records.filter(row => Number(row.h1) === surah).map(({ lastSection, ...heading }) => heading);
  function adjacent(s: number) {
    const row = records.find(h => Number(h.h1) === s);
    if (!row) return;
    const { h1, title, title_en, end, lastSection } = row;
    return { h1, title, title_en, end, lastSection };
  }
  return {
    chapter: required(headings.find((h) => h.level === 1)),
    headings: headings.filter((h) => h.level > 1),
    previousChapter: adjacent(surah - 1),
    nextChapter: adjacent(surah + 1),
  };
}

export async function sectionForAyah(surah: number, ayah: number) {
  const headings = await quranHeadings(surah);
  return headings.find(heading => {
    if (heading.level !== 2) return false;
    const { start, end } = passageHeading(heading);
    return start <= ayah && ayah <= end;
  })?.h2;
}
