import { entryTable, mixedFlag } from "./entries.js";
import { nativeHeadingPath } from "../../../shared/hadith-toc/paths.js";
import { attachCanonicalPaths } from "../library/canonicalHadithLocation.js";
import utils from "../reader/services/Utils.js";
import hdithMetadata from "./services/HdithMetadata.js";
import { gradeDocumentId, indexedGradeFields } from "./gradeIndex.js";
import { rows, required } from "../../db.js";
import { readingHeading, sharhJoin } from "../search/sources.js";
export function headingPath(alias: string, row: Record<string, any>) {
  const parts = [row.h1, row.h2, row.h3, row.h4]
    .slice(0, row.level)
    .map((v) => utils.formatHadithHeadingNumber(v));
  return nativeHeadingPath(alias, parts);
}

// For a chapter (toc r) without its own opening, the first section must
// itself have content. A later populated section cannot replace an empty first.
export function chapterRedirectId(mode: "reader" | "sitemap") {
  // Only the reader needs the first decimal chapter. For a bulk existence
  // check, ordering each lookup would force a scan of the ordinal index.
  const order = mode === "reader" ? "ORDER BY d.ordinal,d.id" : "";
  return `COALESCE(
    (SELECT IF(t.count>0,t.id,NULL) FROM toc t
      WHERE t.bookId=r.bookId AND t.h1=r.h1 AND t.level=2 AND t.h2>=1
        AND (r.h1<>0 OR ${readingHeading})
      ORDER BY t.ordinal,t.id LIMIT 1),
    IF(r.h1>0 AND r.h1=FLOOR(r.h1),
      (SELECT d.id FROM toc d WHERE d.bookId=r.bookId AND d.level=1
        AND d.h1>r.h1 AND d.h1<r.h1+1 AND d.count>0 ${order} LIMIT 1),NULL))`;
}

export async function attachOriginalSections(items: Record<string, any>[], owner?: {alias?: string; virtual?: number | boolean}) {
  if (!owner?.virtual && items.some(item => item.virtualId)) {
    await Promise.all([
      attachOriginalSections(items.filter(item => item.virtualId), {...owner, virtual:true}),
      attachOriginalSections(items.filter(item => !item.virtualId), owner),
    ]);
    return;
  }
  const table = owner?.virtual ? "hadiths_virtual" : "hadiths";
  const byId = new Map(items.map(item => [String(item.virtualId ?? item.id), item]));
  for (const item of items) item.originalSections = [];
  if (!byId.size) return;
  const headings = await rows(
    `SELECT e.id entryId,t.level,t.h1,t.h2,t.h3,t.h4,t.title,t.title_en
       FROM ${table} e LEFT JOIN toc leaf ON leaf.id=e.tocId AND leaf.bookId=e.bookId
       JOIN toc t ON t.bookId=e.bookId AND t.h1=COALESCE(leaf.h1,e.h1)
        AND (t.id=leaf.id OR t.level<COALESCE(leaf.level,4))
        AND (t.level=1 OR (t.h2=COALESCE(leaf.h2,e.h2) AND
             (t.level=2 OR t.h3=COALESCE(leaf.h3,e.h3))))
      WHERE e.id IN (${[...byId.keys()].map(() => "?").join(",")})
      ORDER BY e.id,t.level,t.ordinal,t.id`, [...byId.keys()]);
  for (const {entryId, ...heading} of headings) {
    const item = byId.get(String(entryId))!;
    const alias = owner?.alias ?? item.originBook?.alias ?? item.alias;
    item.originalSections.push({...heading, href: headingPath(alias, heading)});
  }
}

export async function hadithOutline(alias: string, chapter?: string) {
  const [book] = await rows(
    `SELECT b.id,b.type,b.virtual,${mixedFlag} FROM books b WHERE alias=? AND type IN ('hadith','sirah') AND hidden=0`,
    [alias],
  );
  required(book);
  const chapters = chapter === undefined;
  const childrenOnly = chapter === "children";
  const chapterOpening = chapters && book.type === "sirah"
    ? "EXISTS(SELECT 1 FROM hadiths h WHERE h.tocId=t.id AND h.num=t.start)"
    : "0";
  const headings = await rows(
    `SELECT t.id,t.level,t.h1,t.h2,t.h3,t.h4,t.title,t.title_en,t.start,t.end,t.count,
    ${chapterOpening} chapterOpening,
    ${chapters ? `(SELECT s.h2 FROM toc s WHERE s.bookId=t.bookId AND s.level=2 AND s.h1=t.h1 AND ${readingHeading.replaceAll("t.", "s.")} ORDER BY s.ordinal,s.id LIMIT 1)` : "NULL"} firstSection
    FROM toc t WHERE t.bookId=? AND ${readingHeading} AND ${chapters ? "t.level=1 AND (t.h1<>0 OR t.count>0)" : childrenOnly ? "t.level IN (2,3,4)" : "t.h1=? AND t.level IN (2,3,4)"} ORDER BY t.h1,t.h2,t.h3,t.h4,t.ordinal,t.id`,
    chapters || childrenOnly ? [book.id] : [book.id, chapter!],
  );
  if (!chapters && !childrenOnly && headings.some((h) => h.level >= 3)) {
    const table = entryTable(book);
    const positions = await rows(
      `SELECT h2,num,tocId,ROW_NUMBER() OVER (PARTITION BY h2 ORDER BY ${book.virtual ? "num0" : "numInChapter"},ordinal,id)-1 itemOffset
      FROM ${table} entries WHERE bookId=? AND h1=?`,
      [book.id, chapter!],
    );
    const offsets = new Map(
      positions.map((r) => [r.h2 + ":" + r.num, Number(r.itemOffset)]),
    );
    const firstOwned = new Map<number, number>();
    const lastInSection = new Map<string, number>();
    for (const row of positions) {
      const offset = Number(row.itemOffset);
      firstOwned.set(row.tocId, Math.min(firstOwned.get(row.tocId) ?? offset, offset));
      lastInSection.set(row.h2, Math.max(lastInSection.get(row.h2) ?? 0, offset));
    }
    const empty = headings.filter(h => h.level >= 3 && !Number(h.count) && !firstOwned.has(h.id));
    const explanations = book.type === "hadith" && empty.length ? await rows(
      `SELECT DISTINCT s.toc_id FROM hdith_toc_sharh s ${sharhJoin}
       WHERE s.toc_id IN (${empty.map(() => "?").join(",")})
       AND (TRIM(COALESCE(s.text,''))<>'' OR TRIM(COALESCE(s.text_en,''))<>'')`,
      empty.map(h => h.id),
    ) : [];
    const explained = new Set(explanations.map(row => row.toc_id));
    for (const h of headings) {
      if (h.level < 3) continue;
      const owned = firstOwned.get(h.id);
      const start = offsets.get(h.h2 + ":" + h.start);
      h.itemOffset = owned === undefined ? start : Math.min(owned, start ?? owned);
      // The passage reader renders an unnumbered explanation after the last report.
      if (!h.start && !Number(h.count) && explained.has(h.id))
        h.itemOffset ??= lastInSection.get(h.h2) ?? 0;
      h.hasReaderTarget = h.itemOffset !== undefined &&
        (Number(h.count) > 0 || owned !== undefined || explained.has(h.id));
    }
  }
  return {
    items: headings.map((h): Record<string, any> => ({
      ...h,
      path: headingPath(alias, h),
      href:
        book.type === "sirah" && h.level >= 3 && h.start
          ? "/" + alias + ":" + h.start
          : headingPath(
              alias,
              chapters && !Number(h.chapterOpening) && h.firstSection != null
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
  history = false,
) {
  if (history) {
    // A history chapter can have its own opening passage before its first section.
    const [other] = await rows(
      `SELECT t.level,t.h1,t.h2 FROM toc t WHERE t.bookId=? AND t.level IN (1,2)
      AND (t.level=2 OR EXISTS(SELECT 1 FROM hadiths h WHERE h.tocId=t.id)
        OR NOT EXISTS(SELECT 1 FROM toc s WHERE s.bookId=t.bookId AND s.h1=t.h1 AND s.level=2))
      AND (t.ordinal,t.id) ${forward ? ">" : "<"} (?,?)
      ORDER BY t.ordinal ${forward ? "ASC" : "DESC"},t.id ${forward ? "ASC" : "DESC"} LIMIT 1`,
      [bookId, heading.ordinal, heading.id],
    );
    return other ? headingPath(alias, other) : null;
  }
  const op = forward ? ">" : "<",
    order = forward ? "ASC" : "DESC";
  if (Number(heading.level) === 1) {
    const [chapter] = await rows(
      `SELECT t.level,t.h1 FROM toc t WHERE t.bookId=? AND t.level=1 AND t.h1 ${op} ?
       AND (t.h1<>0 OR t.count>0) ORDER BY t.h1 ${order},t.id ${order} LIMIT 1`,
      [bookId, heading.h1],
    );
    return chapter ? headingPath(alias, chapter) : null;
  }
  const [other] = await rows(
    `SELECT t.level,t.h1,t.h2 FROM toc t WHERE t.bookId=? AND t.level IN (1,2)
    AND ${readingHeading} AND (t.h1<>0 OR t.count>0)
    AND (t.level=2 OR NOT EXISTS(SELECT 1 FROM toc s WHERE s.bookId=t.bookId AND s.h1=t.h1 AND s.level=2))
    AND (t.h1 ${op} ? OR (t.h1=? AND COALESCE(t.h2,-1) ${op} ?)) ORDER BY t.h1 ${order},t.h2 ${order},t.id ${order} LIMIT 1`,
    [bookId, heading.h1, heading.h1, heading.h2 ?? -1],
  );
  return other ? headingPath(alias, other) : null;
}
export async function decorateHadiths(items: Record<string, any>[], known = new Map<string, Record<string, any> | null>()) {
  if (!items.length) return;
  const { initialize } = await import("../study/studyGateway.js");
  await initialize();
  await hdithMetadata.attachClassifications(items);
  const ids = items.map((i) => i.id),
    slots = ids.map(() => "?").join(",");
  async function primaryGrades() {
    const missing = new Map(items.filter(item => !known.has(String(item.id)))
      .map(item => [String(item.id), gradeDocumentId(item.id)]));
    const indexed = await indexedGradeFields([...missing.values()], "primaryGrade");
    const grades = new Map(known);
    for (const [id, docId] of missing) {
      if (indexed.has(docId)) grades.set(id, indexed.get(docId)!);
    }
    const fallback = [...missing.keys()].filter(id => !grades.has(id));
    if (fallback.length) {
      const legacy = await rows(
        `SELECT hg.hadithId,g.grade,g.grade_en,r.shortName,r.shortName_en FROM hadiths_grades hg
         JOIN grades g ON g.id=hg.gradeId LEFT JOIN graders r ON r.id=hg.graderId
         WHERE hg.hadithId IN (${fallback.map(() => "?")}) ORDER BY hg.id`, fallback);
      for (const row of legacy) {
        const key = String(row.hadithId);
        if (!grades.has(key)) grades.set(key, row);
      }
    }
    return grades;
  }
  const [grades, also] = await Promise.all([
    primaryGrades(),
    rows(
      `SELECT v.hadithId,v.num,b.alias,b.shortName_en FROM hadiths_virtual v JOIN books b ON b.id=v.bookId WHERE b.hidden=0 AND v.hadithId IN (${slots}) ORDER BY b.ordinal,v.ordinal`,
      ids,
    ),
    attachCanonicalPaths(items),
  ]);
  for (const item of items) {
    const primary = grades.get(String(item.id));
    item.primaryGrades = primary ? [primary] : [];
    item.virtualReferences = also.filter((row) => row.hadithId == item.id);
    delete item.hdithClassificationOptions;
  }
}
