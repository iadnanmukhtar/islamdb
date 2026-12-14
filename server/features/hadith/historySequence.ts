import { rows, settings } from "../../db.js";
import { headingPath } from "./hadithNavigation.js";

type ReadingGroup = {
  href: string;
  section: number | null;
  start: string;
  count: number;
  firstOrdinal: number;
  lastOrdinal: number;
};

function historyGroupHref(alias: string, chapter: string, section: string | null, passage?: string) {
  const path = headingPath(alias, { h1: chapter, h2: section, level: section == null ? 1 : 2 });
  return passage ? path + "?passage=" + encodeURIComponent(passage) : path;
}

export function historyPage(href: string, position: number, limit?: number) {
  const size = limit ?? settings.search.itemsPerPage;
  const offset = Math.floor(position / size) * size;
  const path = new URL(href, "http://localhost");
  if (offset) path.searchParams.set("o", String(offset));
  if (limit) path.searchParams.set("limit", String(size));
  return { size, offset, path };
}

// Resolve sitemap links in one bulk read instead of opening each passage.
// Numbered sections use reader order. Unnumbered runs restart after each section.
export async function historyPageUrls() {
  const records = await rows(`SELECT b.alias,h.h1,h.h2,h.num,
    ROW_NUMBER() OVER (PARTITION BY h.bookId,h.h1,h.h2 ORDER BY h.numInChapter,h.ordinal,h.id)-1 positionInSection
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND b.type='sirah'
    ORDER BY h.bookId,h.h1,h.ordinal,h.id`);
  const urls = new Map<string, string>();
  let previousChapter: string | undefined;
  let opening: {href: string; count: number} | undefined;
  for (const row of records) {
    const chapter = row.alias + "/" + row.h1;
    if (row.h2 != null || chapter !== previousChapter) opening = undefined;
    if (row.h2 == null && !opening) {
      const passage = chapter === previousChapter ? row.num : undefined;
      opening = {href: historyGroupHref(row.alias, row.h1, null, passage), count: 0};
    }
    const href = opening?.href ?? historyGroupHref(row.alias, row.h1, row.h2);
    const { path } = historyPage(href, opening ? opening.count++ : Number(row.positionInSection));
    urls.set("/" + row.alias + ":" + row.num, path.pathname + path.search);
    previousChapter = chapter;
  }
  return urls;
}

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
    groups.push({
      href: historyGroupHref(alias, chapter, row.h2, direct && last ? row.num : undefined),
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
