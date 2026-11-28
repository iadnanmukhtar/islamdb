import { rows, required } from "../db.js";
import { shared } from "../shared.js";
export function headingPath(alias: string, row: Record<string, any>) {
  const parts = [row.h1, row.h2, row.h3]
    .slice(0, row.level)
    .map((v) => shared("./lib/Utils").formatHadithHeadingNumber(v));
  return "/" + alias + "/" + parts.join("/");
}
export async function hadithOutline(alias: string, chapter?: string) {
  const [book] = await rows(
    "SELECT id FROM books WHERE alias=? AND type='hadith' AND hidden=0",
    [alias],
  );
  required(book);
  const chapters = chapter === undefined;
  const childrenOnly = chapter === "children";
  const headings = await rows(
    `SELECT t.id,t.level,t.h1,t.h2,t.h3,t.title,t.title_en,t.start,t.end,t.count,
    ${chapters ? "(SELECT s.h2 FROM toc s WHERE s.bookId=t.bookId AND s.level=2 AND s.h1=t.h1 ORDER BY s.ordinal,s.id LIMIT 1)" : "NULL"} firstSection
    FROM toc t WHERE t.bookId=? AND ${chapters ? "t.level=1 AND (t.h1<>0 OR t.count>0)" : childrenOnly ? "t.level IN (2,3)" : "t.h1=? AND t.level IN (2,3)"} ORDER BY t.h1,t.h2,t.h3,t.ordinal,t.id`,
    chapters || childrenOnly ? [book.id] : [book.id, chapter!],
  );
  return {
    items: headings.map((h) => ({
      ...h,
      path: headingPath(alias, h),
      href: headingPath(
        alias,
        chapters && h.firstSection != null
          ? { ...h, h2: h.firstSection, level: 2 }
          : h,
      ),
    })),
  };
}
export async function neighboringHeading(
  bookId: number,
  alias: string,
  heading: Record<string, any>,
  forward: boolean,
) {
  const op = forward ? ">" : "<",
    order = forward ? "ASC" : "DESC";
  const [other] = await rows(
    `SELECT t.level,t.h1,t.h2 FROM toc t WHERE t.bookId=? AND t.level IN (1,2)
    AND (t.level=2 OR NOT EXISTS(SELECT 1 FROM toc s WHERE s.bookId=t.bookId AND s.h1=t.h1 AND s.level=2))
    AND (t.h1 ${op} ? OR (t.h1=? AND COALESCE(t.h2,-1) ${op} ?)) ORDER BY t.h1 ${order},t.h2 ${order},t.id ${order} LIMIT 1`,
    [bookId, heading.h1, heading.h1, heading.h2 ?? -1],
  );
  return other ? headingPath(alias, other) : null;
}
export async function decorateHadiths(items: Record<string, any>[]) {
  if (!items.length) return;
  const { initialize } = await import("./studyGateway.js");
  await initialize();
  await shared("./lib/HdithMetadata").attachClassifications(items);
  const ids = items.map((i) => i.id),
    slots = ids.map(() => "?").join(",");
  const [grades, also] = await Promise.all([
    rows(
      `SELECT hg.hadithId,g.grade,g.grade_en,r.shortName,r.shortName_en FROM hadiths_grades hg JOIN grades g ON g.id=hg.gradeId LEFT JOIN graders r ON r.id=hg.graderId WHERE hg.hadithId IN (${slots}) ORDER BY hg.id`,
      ids,
    ),
    rows(
      `SELECT v.hadithId,v.num,b.alias,b.shortName_en FROM hadiths_virtual v JOIN books b ON b.id=v.bookId WHERE b.hidden=0 AND v.hadithId IN (${slots}) ORDER BY b.ordinal,v.ordinal`,
      ids,
    ),
  ]);
  for (const item of items) {
    item.primaryGrades = grades
      .filter((row) => row.hadithId == item.id)
      .slice(0, 1);
    item.virtualReferences = also.filter((row) => row.hadithId == item.id);
    delete item.hdithClassificationOptions;
  }
}
