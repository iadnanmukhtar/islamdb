import { required, rows } from "../../db.js";
import { headingFields } from "../reader/fields.js";

export function quranHeadings(surah: number) {
  return rows(
    `SELECT ${headingFields},t.surah_ayahs,t.surah_revelation revelation FROM toc t JOIN books b ON b.id=t.bookId
     WHERE b.alias='quran' AND t.h1=? AND t.quran_subdivision IS NULL AND t.level IN (1,2,3)
     ORDER BY t.h2,t.level,t.h3,t.ordinal,t.id`,
    [surah],
  );
}

export async function studyOutline(surah: number) {
  const [headings, adjacent] = await Promise.all([
    quranHeadings(surah),
    rows(
      `SELECT t.h1,t.title,t.title_en,t.end,
        (SELECT MAX(s.h2) FROM toc s WHERE s.bookId=t.bookId AND s.h1=t.h1 AND s.level=2 AND s.quran_subdivision IS NULL) lastSection
      FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias='quran' AND t.level=1
      AND t.quran_subdivision IS NULL AND t.h1 IN (?,?)`,
      [surah - 1, surah + 1],
    ),
  ]);
  return {
    chapter: required(headings.find((h) => h.level === 1)),
    headings: headings.filter((h) => h.level > 1),
    previousChapter: adjacent.find((h) => Number(h.h1) === surah - 1),
    nextChapter: adjacent.find((h) => Number(h.h1) === surah + 1),
  };
}
