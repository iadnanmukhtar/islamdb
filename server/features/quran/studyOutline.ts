import { cachedReader } from "../../http/readerCache.js";
import { required, rows } from "../../db.js";
import { headingFields } from "../reader/fields.js";

export function quranHeadings(surah: number) {
  return cachedReader(["quran-headings", surah], () => rows(
    `SELECT ${headingFields},t.surah_ayahs,t.surah_revelation revelation FROM toc t JOIN books b ON b.id=t.bookId
     WHERE b.alias='quran' AND t.h1=? AND t.quran_subdivision IS NULL AND t.level IN (1,2,3)
     ORDER BY t.h2,t.level,t.h3,t.ordinal,t.id`,
    [surah],
  ));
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

export async function sectionForAyah(surah: number, ayah: number) {
  const headings = await quranHeadings(surah);
  const matches = headings.filter(heading => {
    const start = Number.parseInt(String(heading.start).split(":").at(-1) || "", 10);
    const count = Number(heading.count);
    return Number.isInteger(start) && start <= ayah && ayah < start + count;
  });
  // A subsection can extend beyond the stored range of its parent passage.
  const subsection = matches.find(heading => heading.level === 3 &&
    headings.some(parent => parent.level === 2 && parent.h2 === heading.h2));
  return subsection?.h2 ?? matches.find(heading => heading.level === 2)?.h2;
}
