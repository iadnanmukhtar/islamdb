import type { Index } from "meilisearch";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { jadwalAlias } from "../quran/irab.js";
import { jadwalDocuments } from "./studyDocuments.js";
import { rows } from "../../db.js";
import { attachIndexGrades } from "../hadith/gradeIndex.js";
import { attachVirtualReferences } from "./hadithIndex.js";
import { attachPassageProjections } from "./passageProjection.js";
import { toDocument, type Document } from "./searchService.js";
import { indexSources } from "./sources.js";

// Bulk rebuilds, incremental scans and admin saves all replace whole documents.
// The selection limits the owners, never the sibling placements of an owner.
export async function buildIndexDocuments(
  source: string, batch: Record<string, any>[], query = rows,
): Promise<Document[]> {
  if (source === "record") {
    // Several placement IDs in one request can lead back to the same report.
    batch = [...new Map(batch.map(row => [String(row.sourceId), row])).values()];
    const reports = batch.filter(row => row.corpus === "hadith");
    await Promise.all([
      attachIndexGrades(reports, query),
      attachVirtualReferences(reports, query),
      attachPassageProjections(batch.filter(row => row.corpus === "quran"), query),
    ]);
  }
  if (source === "commentary") {
    return batch.flatMap(row => row.book === jadwalAlias
      ? [...jadwalDocuments({id:row.sourceId, bookOrdinal:row.bookOrdinal, surah:row.reader_surah, ayahFrom:row.reader_ayahFrom,
          ayahTo:row.reader_ayahTo, text:row.reader_text})] as Document[]
      : [toDocument(source, row)]);
  }
  return batch.map(row => {
    const doc = toDocument(source, row);
    if (source === "record" && doc.corpus === "quran") doc.passage = row.passage;
    return doc;
  });
}

export async function indexDocumentsById(
  conn: PoolConnection, source: string, ids: string[],
): Promise<Document[]> {
  if (!ids.length) return [];
  const s = indexSources[source];
  const query: typeof rows = async (sql, params = []) =>
    (await conn.execute<RowDataPacket[]>(sql, params))[0];
  const batch = await query(
    `SELECT ${s.id} sourceId,${s.fields} FROM ${s.from}
     WHERE ${s.id} IN (${ids.map(() => "?")}) AND (${s.where})`, ids);
  return buildIndexDocuments(source, batch, query);
}

// Split between reports. All placements and notes travel in the same write.
export function* documentBatches(documents: Document[]) {
  let batch: Document[] = [], bytes = 0;
  for (const doc of documents) {
    const size = Buffer.byteLength(JSON.stringify(doc));
    if (batch.length && bytes + size > 4 * 1024 * 1024) {
      yield batch;
      batch = [];
      bytes = 0;
    }
    batch.push(doc);
    bytes += size;
  }
  if (batch.length) yield batch;
}

// SQL has only the current owner. The index also knows the previous owner
// after a move, deletion or interrupted write.
export async function indexedVirtualOwners(
  index: Index<Document>, selection: { ids: string[] } | { book: string },
) {
  const owners = new Set<string>();
  const collect = async (filter: string) => {
    for (let offset = 0; ; offset += 500) {
      const { results, total } = await index.getDocuments({
        filter, fields: ["sourceId"], offset, limit: 500,
      });
      for (const doc of results) owners.add(doc.sourceId);
      if (!results.length || offset + results.length >= total) break;
    }
  };
  if ("book" in selection) {
    await collect("virtualReferences.book = " + JSON.stringify(selection.book));
  } else {
    for (let i = 0; i < selection.ids.length; i += 500)
      await collect("virtualReferences.id IN " + JSON.stringify(selection.ids.slice(i, i + 500)));
  }
  return owners;
}
