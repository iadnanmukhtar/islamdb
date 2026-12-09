import { indexedReaderPart } from "../reader/detailIndex.js";
import { rows } from "../../db.js";
import { cachedReader } from "../../http/readerCache.js";
import { queryRequest, logSlowQuery } from "../../slowQuery.js";
import { indexName, searchClient } from "../search/client.js";
import { commentaryStamp, verseStamp } from "../reader/fields.js";

type Entry = { id: string; first: number; last: number; stamp: string };
type Data = Record<string, any>;

// Include even blank or Urdu-only passages. Search membership is narrower
// than reader membership. These ordered manifests also fence incomplete reindexes.
export function commentaryChapter(
  book: number,
  surah: number,
): Promise<Entry[]> {
  return cachedReader(["tafsir-members", book, surah], () =>
    indexedReaderPart("tafsir:" + book, String(surah), "tafsirMembers", async () => (
      await rows(
        `SELECT c.id,c.ayahFrom first,c.ayahTo last,${commentaryStamp} stamp
    FROM hadiths_commentary c WHERE c.bookId=? AND c.surah=? ORDER BY c.ayahFrom,c.passageNum,c.id`,
        [book, surah],
      )
    ).map(membership)),
  );
}
export function verseChapter(surah: number): Promise<Entry[]> {
  return cachedReader(["verse-members", surah], () =>
    indexedReaderPart("quran", String(surah), "verseMembers", async () => (
      await rows(
        `SELECT h.id,h.numInChapter first,h.numInChapter last,${verseStamp} stamp
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.alias='quran' AND h.h1=?
    ORDER BY h.numInChapter,h.ordinal,h.id`,
        [surah],
      )
    ).map(membership)),
  );
}
function membership(row: Data): Entry {
  return {
    id: String(row.id),
    first: Number(row.first),
    last: Number(row.last),
    stamp: row.stamp,
  };
}

// The manifest already applies ordering and pagination before a partial SQL read.
export function missingPassageFilter(column: "h.id" | "c.id" | "id", ids?: string[]) {
  return ids ? " AND " + column + " IN (" + ids.map(() => "?").join(",") + ")" : "";
}

let retryAfter = 0;
export async function indexedPassageRows(
  source: "record" | "commentary",
  members: Entry[],
  fallback: (missingIds?: string[]) => Promise<Data[]>,
): Promise<Data[]> {
  if (!members.length) return [];
  const request = queryRequest.getStore();
  if (request?.freshReader || request?.skipReaderIndex || request?.flushKeys || Date.now() < retryAfter)
    return fallback();
  const start = performance.now();
  let failed = false;
  const found = new Map<string, Data>();
  try {
    const ids = members.map((entry) => source + "_" + entry.id);
    const index = searchClient("write", 1200).index(indexName);
    const docs = await index.getDocuments<{
      id: string;
      readerStamp?: string;
      readerPayload?: string;
    }>({
      ids,
      filter: [],
      limit: ids.length,
      fields: ["id", "readerStamp", "readerPayload"],
    });
    const byId = new Map(docs.results.map(doc => [doc.id, doc]));
    for (const [i, member] of members.entries()) {
      const doc = byId.get(ids[i]);
      if (!doc?.readerPayload || doc.readerStamp !== member.stamp) continue;
      try {
        const row = JSON.parse(doc.readerPayload);
        if (String(row?.id) === member.id) found.set(member.id, row);
      } catch { /* Reload a malformed row from SQL along with other misses. */ }
    }
  } catch {
    failed = true;
    retryAfter = Date.now() + 5000;
  } finally {
    logSlowQuery(start, failed, () => ({
      engine: "meilisearch",
      operation: "reader_" + source,
      index: indexName,
    }));
  }
  if (!found.size) return fallback();
  const missing = members.filter(member => !found.has(member.id)).map(member => member.id);
  if (missing.length) {
    for (const row of await fallback(missing)) found.set(String(row.id), row);
  }
  return members.flatMap(member => found.get(member.id) ?? []);
}
