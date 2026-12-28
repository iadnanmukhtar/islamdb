import { rows } from "../../../db.js";
import type { RowDataPacket } from "mysql2";
import { headingPath } from "../../hadith/hadithNavigation.js";
import contentIdentity from "../../notebook/services/ContentIdentity.js";

type SourceRow = Omit<RowDataPacket, "constructor">;
const { title, readableReference } = contentIdentity;

// Resolve the actual target by type. A heading and a report can share a numeric ID,
// and old heading interactions may contain the unrelated report's reference.
function joins(alias: string) {
  return `LEFT JOIN content_items ci ON ${alias}.type='content' AND ci.id=${alias}.hadithId
    LEFT JOIN toc heading ON ${alias}.type='toc' AND heading.id=${alias}.hadithId
    LEFT JOIN hadiths report ON COALESCE(${alias}.type,'hadith')='hadith' AND report.id=${alias}.hadithId
    LEFT JOIN books source_book ON source_book.id=COALESCE(heading.bookId,report.bookId) AND source_book.hidden=0`;
}

function fields(includeReportText = false) {
  const reportTitle = includeReportText ? "COALESCE(NULLIF(report.title_en,''),report.title)" : "NULL";
  const reportText = includeReportText ? "COALESCE(NULLIF(report.body_en,''),report.body)" : "NULL";
  return `ci.url AS source_url, source_book.alias AS source_alias, report.num AS source_number,
    heading.level, heading.h1, heading.h2, heading.h3, heading.start AS source_start, heading.end AS source_end,
    CASE WHEN ci.id IS NOT NULL THEN ci.title
      WHEN source_book.id IS NOT NULL THEN COALESCE(NULLIF(heading.title_en,''),NULLIF(heading.title,''),${reportTitle})
    END AS source_title,
    CASE WHEN source_book.id IS NULL THEN NULL
      WHEN heading.id IS NULL THEN ${reportText}
      WHEN COALESCE(NULLIF(heading.title_en,''),NULLIF(heading.title,'')) IS NULL
        THEN COALESCE(NULLIF(heading.intro_en,''),heading.intro)
    END AS source_text`;
}

function headingSource(row: SourceRow) {
  const path = headingPath(row.source_alias, row);
  if (row.source_alias === "quran") {
    const start = String(row.source_start || "");
    const end = String(row.source_end || start);
    const ref = start === end ? start : start + "-" + end.split(":")[1];
    const anchor = row.level === 1 ? "reader-reflections-" : "study-reflections-";
    return { reference: /^\d+:\d+(?:-\d+)?$/.test(ref) ? readableReference(ref) : "",
      url: path + "#" + anchor + row.hadithId };
  }
  const number = path.split("/").slice(2).join(".");
  return { reference: readableReference(row.source_alias + ":" + number), url: path + "#reader-reflections-" + row.hadithId };
}

function location(row: SourceRow) {
  if (row.type === "content") {
    const url = String(row.source_url || "");
    if (!url || /^\/?items\/\d+\b/.test(url)) return { reference: "", url: "/community" };
    return { reference: readableReference(url), url };
  }
  if (row.type === "toc" && row.source_alias) return headingSource(row);
  const stored = contentIdentity.reference(row.ref_num);
  // Keep public citations usable even when a former book alias has left the catalog.
  const internal = /^(?:items?|toc|heading|content|hadith|sharh|heading-sharh|intro|tafsir|tafsir-heading):/i;
  const publicReport = !internal.test(stored) && /^[a-z][\w-]*:[\w.:-]+$/i.test(stored);
  const ref = publicReport ? stored : row.source_alias && row.source_number
    ? row.source_alias + ":" + row.source_number : "";
  if (!ref) return { reference: "", url: "/community" };
  return { reference: readableReference(ref), url: (ref.startsWith("quran:") ? "/quran/translations/" : "/") + ref };
}

function fromRow(row: SourceRow) {
  const source = location(row);
  return { ...source, title: title(row.source_title, row.source_text, "a source passage") };
}

async function resolve(row: { type: string; hadithId: number | string | null; ref_num?: string }) {
  const [item] = await rows(`SELECT ${fields(true)} FROM (SELECT ? AS type, ? AS hadithId) target
    ${joins("target")}`, [row.type, row.hadithId]);
  return fromRow({ ...row, ...item });
}

export default { resolve, title, fields, joins, fromRow, location };
