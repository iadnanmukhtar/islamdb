import { rows } from "../../db.js";
import { headingPath } from "./hadithNavigation.js";

type ReadingGroup = {
  href: string;
  section: number | null;
  start: string;
  count: number;
  firstOrdinal: number;
  lastOrdinal: number;
};

// A chapter can own passages before, between or after its sections. Keep each
// contiguous group in source order without assigning those passages to a section.
export async function historySequence(bookId: number, alias: string, chapter: string) {
  const positions = await rows(
    `SELECT h2, MIN(ordinal) firstOrdinal, MAX(ordinal) lastOrdinal, COUNT(*) total, NULL num
     FROM hadiths WHERE bookId=? AND h1=? AND h2 IS NOT NULL GROUP BY h2
     UNION ALL
     SELECT NULL,ordinal,ordinal,1,num FROM hadiths WHERE bookId=? AND h1=? AND h2 IS NULL
     ORDER BY firstOrdinal`,
    [bookId, chapter, bookId, chapter],
  );
  const groups: ReadingGroup[] = [];
  for (const row of positions) {
    const direct = row.h2 == null;
    const last = groups.at(-1);
    if (direct && last?.section === null) {
      last.count++;
      last.lastOrdinal = Number(row.lastOrdinal);
      continue;
    }
    const path = headingPath(alias, { h1: chapter, h2: row.h2, level: direct ? 1 : 2 });
    groups.push({
      href: direct && last ? path + "?passage=" + encodeURIComponent(row.num) : path,
      section: direct ? null : Number(row.h2),
      start: row.num || "",
      count: Number(row.total),
      firstOrdinal: Number(row.firstOrdinal),
      lastOrdinal: Number(row.lastOrdinal),
    });
  }
  return groups;
}

export async function adjacentHistoryChapter(bookId: number, alias: string, h1: string, forward: boolean) {
  const [chapter] = await rows(
    `SELECT h1 FROM toc WHERE bookId=? AND level=1 AND count>0 AND h1 ${forward ? ">" : "<"} ?
     ORDER BY h1 ${forward ? "ASC" : "DESC"} LIMIT 1`,
    [bookId, h1],
  );
  if (!chapter) return undefined;
  return (await historySequence(bookId, alias, chapter.h1)).at(forward ? 0 : -1);
}
