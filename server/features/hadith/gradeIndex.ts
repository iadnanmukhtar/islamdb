import { pendingGradeDocuments } from "../../http/readerCache.js";
import hdithMetadata from "./services/HdithMetadata.js";
import { rows } from "../../db.js";
import { indexName, searchClient } from "../search/searchService.js";
import { logSlowQuery, queryRequest } from "../../slowQuery.js";

type Row = Record<string, any>;
export interface ReportGrades {
  grades: Row[];
  legacy: Row[];
  opinions: Row[];
}

const empty = (): ReportGrades => ({ grades: [], legacy: [], opinions: [] });

export async function loadGradeData(
  ids: string[],
  query = rows,
  resolveOpinions = true,
) {
  const result = new Map(ids.map((id) => [id, empty()]));
  if (!ids.length) return result;
  const metadata = hdithMetadata;
  const slots = ids.map(() => "?").join(",");
  const opinionFields = resolveOpinions
    ? metadata.gradeFields()
    : "hg.id,hg.grader,hg.grade,hg.source_name,hg.source_url";
  const [scholarly, legacy, pairs] = await Promise.all([
    query(
      `SELECT hg.hadith_id, hg.grader_en originalGraderEn,hg.grade_en originalGradeEn,
      ${opinionFields} FROM hdith_hadith_grades hg
      WHERE hg.hadith_id IN (${slots}) ORDER BY hg.hadith_id,hg.ordinal,hg.id`,
      ids,
    ),
    query(
      `SELECT hg.hadithId,g.grade,g.grade_en,r.shortName,r.shortName_en,r.name,r.name_en,hg.comment
      FROM hadiths_grades hg JOIN grades g ON g.id=hg.gradeId LEFT JOIN graders r ON r.id=hg.graderId
      WHERE hg.hadithId IN (${slots}) ORDER BY hg.id`,
      ids,
    ),
    resolveOpinions
      ? query(
          "SELECT pair_type,pair_key,value_ar,value_en FROM hdith_bilingual_pairs WHERE hidden=0 AND pair_type IN ('grade','grader')",
        )
      : [],
  ]);
  for (const {
    hadith_id,
    originalGradeEn,
    originalGraderEn,
    ...row
  } of scholarly) {
    const report = result.get(String(hadith_id))!;
    report.grades.push({
      id: row.id,
      grader: row.grader,
      grader_en: originalGraderEn,
      grade: row.grade,
      grade_en: originalGradeEn,
      source_name: row.source_name,
      source_url: row.source_url,
    });
    if (resolveOpinions) report.opinions.push(row);
  }
  for (const report of result.values())
    report.opinions = metadata.renderedGrades(report.opinions, pairs);
  for (const { hadithId, ...row } of legacy)
    result.get(String(hadithId))!.legacy.push(row);
  return result;
}

export function primaryGrade(id: unknown, legacy: Row[]) {
  const first = legacy[0];
  if (!first) return null;
  const { grade, grade_en, shortName, shortName_en } = first;
  return { hadithId: id, grade, grade_en, shortName, shortName_en };
}

export async function attachIndexGrades(batch: Row[], query = rows) {
  const reports = batch.filter((r) => r.corpus === "hadith");
  const grades = await loadGradeData(
    [...new Set(reports.map((r) => String(r.reportId)))],
    query,
  );
  for (const row of reports) {
    row.reportGrades = grades.get(String(row.reportId))!;
    row.primaryGrade = primaryGrade(row.reportId, row.reportGrades.legacy);
  }
}

type GradeFields = { reportGrades: ReportGrades; primaryGrade: Row | null };
export async function indexedGradeFields<K extends keyof GradeFields>(
  ids: string[],
  field: K,
) {
  const result = new Map<string, GradeFields[K]>();
  if (!ids.length || queryRequest.getStore()?.freshReader) return result;
  try {
    // These indexed fields have no source stamp. Read changed reports from SQL
    // until every job affecting their physical or virtual document has finished.
    const pending = await pendingGradeDocuments(ids);
    const current = ids.filter(id => !pending.has(id));
    const index = searchClient("write").index(indexName);
    for (let i = 0; i < current.length; i += 500) {
      const batch = current.slice(i, i + 500);
      const start = performance.now();
      let failed = true;
      try {
        const docs = await index.getDocuments<GradeFields & { id: string }>({
          filter: [],
          ids: batch,
          fields: ["id", field],
          limit: batch.length,
        });
        for (const doc of docs.results)
          if (Object.hasOwn(doc, field)) result.set(doc.id, doc[field]);
        failed = false;
      } finally {
        logSlowQuery(start, failed, () => ({
          engine: "meilisearch",
          operation: "hadith_grades",
          index: indexName,
        }));
      }
    }
  } catch {
    // Existing readers also serve during index rebuilds and search outages.
  }
  return result;
}

export function gradeDocumentId(
  id: string | number,
  virtualId?: string | number,
) {
  return virtualId == null ? "record_" + id : "virtual_" + virtualId;
}

export async function reportGradeData(
  id: string,
  isHadith = true,
  virtualId?: string | number,
): Promise<ReportGrades> {
  const key = String(id);
  if (!isHadith) return (await loadGradeData([key], rows, false)).get(key)!;
  const docId = gradeDocumentId(id, virtualId);
  return (
    (await indexedGradeFields([docId], "reportGrades")).get(docId) ??
    (await loadGradeData([key])).get(key)!
  );
}
