import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";
import type { Index } from "meilisearch";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { isDeepStrictEqual } from "node:util";
import { passageBounds } from "../quran/studyOutline.js";
import { indexName, searchClient } from "./client.js";
import { documentBatches, indexDocumentsById } from "./indexDocuments.js";
import type { Document } from "./searchService.js";
import { indexSources } from "./sources.js";

function* batches<T>(items: T[]) {
  for (let i = 0; i < items.length; i += 200) yield items.slice(i, i + 200);
}

async function addExpected(
  conn: PoolConnection, expected: Map<string, Document>, kind: "record" | "intro", ids: string[],
  refs?: Map<string, string>,
) {
  const documents = await indexDocumentsById(conn, kind, ids);
  for (const doc of documents) {
    if (doc.book !== "quran" || expected.has(doc.id) || !ids.includes(doc.sourceId))
      throw Error("Unexpected Quran index source " + doc.id);
    if (kind === "record" && (!doc.passage || (refs && doc.url !== "/quran:" + refs.get(doc.sourceId))))
      throw Error("Missing Quran passage projection for " + doc.id);
    // Match the serialized representation, including nested headings and links.
    expected.set(doc.id, JSON.parse(JSON.stringify(doc)));
  }
  if (kind === "record" && documents.length !== ids.length) throw Error("Incomplete Quran record projection");
}

// Check the source before treating a missing search document as an index problem.
// The invocation at 1:0 belongs to Study but is outside the 6,236 numbered ayat.
async function passageSource(conn: PoolConnection, first: number, last: number, previousHeadingIds: string[]) {
  const [verses] = await conn.execute<RowDataPacket[]>(
    `SELECT h.id,h.h1,h.numInChapter,h.num FROM hadiths h
     WHERE h.bookId=0 AND h.h1 BETWEEN ? AND ? ORDER BY h.h1,h.numInChapter,h.id`, [first, last]);
  const refs = new Map<string, string>();
  for (let s = first; s <= last; s++) {
    const bounds = passageBounds(s);
    for (let a = bounds.first; a <= bounds.last; a++) {
      const row = verses[refs.size], ref = s + ":" + a;
      if (!row || Number(row.h1) !== s || Number(row.numInChapter) !== a || row.num !== ref || refs.has(String(row.id)))
        throw Error("Quran source gap or overlap at " + ref);
      refs.set(String(row.id), ref);
    }
  }
  if (refs.size !== verses.length) throw Error("Extra Quran source ayah after surah " + last);
  // A whole-index check must discover missing introduction articles from
  // SQL, even when no indexed identity remains to point to chapter zero.
  const complete = first === 1 && last === CANONICAL_AYAH_COUNTS.length;
  const [headings] = await conn.execute<RowDataPacket[]>(
    `SELECT t.id FROM toc t WHERE t.bookId=0 AND t.h1 BETWEEN ? AND ?
     AND ((t.h1=0 AND t.level=2) OR (t.h1>0 AND t.level IN (1,2,3) AND t.quran_subdivision IS NULL))`,
    [complete ? 0 : first, last]);
  const headingIds = new Set(headings.map(h => String(h.id)));
  const expected = new Map<string, Document>();
  for (const ids of batches([...refs.keys()])) await addExpected(conn, expected, "record", ids, refs);
  for (const ids of batches([...headingIds])) await addExpected(conn, expected, "intro", ids);
  const keys = new Set(expected.keys());
  for (const id of headingIds) keys.add("intro_" + id);
  const removed = new Set(previousHeadingIds.filter(id => !headingIds.has(id)).map(id => "intro_" + id));
  return { first, last, complete, expected, headingIds, keys, removed, refs };
}

const identityFields = ["id", "sourceId", "corpus", "book", "url"] as const;
type Identity = Pick<Document, typeof identityFields[number]>;
function quranIdentity(doc: Identity) {
  return doc.corpus === "quran" || doc.book === "quran" || (Array.isArray(doc.book) && doc.book.includes("quran"));
}

// URL and surah are not filterable. Page through lightweight identities only,
// then check SQL ownership before removing an unfamiliar primary key. A document
// from another chapter may have a stale URL pointing into this one.
async function extraDocuments(
  conn: PoolConnection, index: Index<Document>, scope: Awaited<ReturnType<typeof passageSource>>,
) {
  const { first, last, complete, expected, headingIds, keys, removed, refs } = scope;
  const claimed = new Set<string>();
  const seen = new Map<string, Identity>();
  let count: number | undefined;
  do {
    const { results, total } = await index.getDocuments({
      filter: 'book = "quran" OR corpus = "quran"', fields: [...identityFields],
      offset: seen.size, limit: 1000,
    });
    count ??= total;
    if (!Number.isSafeInteger(total) || count !== total || seen.size + results.length > count ||
        (!results.length && seen.size < count)) throw Error("Incomplete Quran index identity scan");
    for (const doc of results) {
      const key = String(doc.id);
      if (doc.id == null || !key || seen.has(key) || !quranIdentity(doc))
        throw Error("Invalid or repeated Quran index identity");
      seen.set(key, doc);
      if (expected.has(key)) continue;
      // A stale corpus must not hide a duplicate with a Quran URL. Prefer
      // canonical keys for ownership, keeping other index sources untouched.
      const namespace = /^(\w+)_\d+$/.exec(key)?.[1];
      if (namespace && Object.hasOwn(indexSources, namespace) && namespace !== "record" && namespace !== "intro") continue;
      const verse = /^\/quran:(\d+):/.exec(doc.url);
      const heading = /^\/quran\/(\d+)(?:\/|$)/.exec(doc.url);
      const kind = namespace === "record" || namespace === "intro" ? namespace
        : verse || doc.corpus === "quran" ? "record"
        : heading || doc.corpus === "intro" || doc.corpus === "toc" ? "intro" : undefined;
      if (!kind) continue;
      const chapter = Number((verse ?? heading)?.[1]);
      const sourceKey = kind + "_" + doc.sourceId;
      if (complete || (chapter >= first && chapter <= last) || (kind === "record" ? refs : headingIds).has(String(doc.sourceId)) ||
          (sourceKey !== doc.id && removed.has(sourceKey)))
        claimed.add(key);
    }
  } while (seen.size < count);
  const extra = new Set([...claimed, ...removed]);
  for (const kind of ["record", "intro"] as const) {
    const candidates = [...extra].flatMap(key => {
      const match = /^(record|intro)_(\d+)$/.exec(key);
      if (!match || match[1] !== kind || expected.has(key)) return [];
      // Already projected: an ineligible heading must lose its old introduction.
      return kind === "intro" && headingIds.has(match[2]) ? [] : [match[2]];
    });
    for (const ids of batches(candidates)) {
      const [owners] = await conn.execute<RowDataPacket[]>(
        `SELECT id,bookId FROM ${kind === "record" ? "hadiths" : "toc"} WHERE id IN (${ids.map(() => "?")})`, ids);
      const repair: string[] = [];
      for (const owner of owners) {
        const key = kind + "_" + owner.id;
        if (String(owner.bookId) === "0" && claimed.has(key)) repair.push(String(owner.id));
        else extra.delete(key);
      }
      // Restore the other surah's document and retain its full projection for verification.
      if (repair.length) await addExpected(conn, expected, kind, repair);
    }
  }
  for (const key of extra) keys.add(key);
  return seen;
}

export async function passageRevision(conn: PoolConnection, forShare = false): Promise<string> {
  const [[book]] = await conn.execute<RowDataPacket[]>(
    "SELECT CAST(content_lastmod AS CHAR) revision FROM books WHERE id=0 AND alias='quran'" +
    (forShare ? " FOR SHARE" : ""), []);
  if (!book?.revision) throw Error("Missing Quran revision");
  return book.revision;
}

// Called with the same generation lock as a full rebuild. Keep the durable job
// pending on task failure, an incomplete scan, or a successful but partial write.
export async function repairPassageIndex(
  conn: PoolConnection, surah: number, previousHeadingIds: string[],
): Promise<void> {
  const chapters = CANONICAL_AYAH_COUNTS.length;
  if (!Number.isInteger(surah) || surah < 1 || surah > chapters) throw Error("Invalid Quran surah");
  // The generation lock coordinates index writers. Admins can still commit a
  // new outline during the scan. Retry against it before acknowledging the job.
  const before = await passageRevision(conn);
  await checkPassageIndex(conn, Math.max(1, surah - 1), Math.min(chapters, surah + 1), previousHeadingIds, true);
  if (before !== await passageRevision(conn)) throw Error("Quran changed during index verification");
}

// Call once for the whole range during maintenance so that adjacent windows
// don't read the same documents repeatedly. Counts describe the initial scan.
export async function checkPassageIndex(
  conn: PoolConnection, first: number, last: number, previousHeadingIds: string[], apply: boolean,
  target = indexName,
) {
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 ||
      last > CANONICAL_AYAH_COUNTS.length || first > last) throw Error("Invalid Quran surah range");
  const scope = await passageSource(conn, first, last, previousHeadingIds);
  const { expected, keys } = scope;
  const client = searchClient("write"), index = client.index<Document>(target);
  async function compare() {
    const seen = await extraDocuments(conn, index, scope);
    const replace: Document[] = [], stale = new Set<string>();
    let missing = 0;
    for (const ids of batches([...keys])) {
      const { results, total } = await index.getDocuments({ ids, filter: [], limit: ids.length });
      if (results.length !== total) throw Error("Incomplete Quran index document read");
      const actual = new Map(results.map(doc => [String(doc.id), doc]));
      if (actual.size !== results.length || [...actual.keys()].some(id => !ids.includes(id)))
        throw Error("Unexpected or repeated Quran index document");
      for (const id of ids) {
        // A partial ID lookup must never hide an alias found by the paginated
        // scan. Conversely, a Quran document fetched by ID belongs in that scan.
        const identity = seen.get(id), doc = actual.get(id);
        if (identity ? !doc || identityFields.some(field => !isDeepStrictEqual(identity[field], doc[field]))
          : doc && quranIdentity(doc))
          throw Error("Inconsistent Quran index identity for " + id);
        const source = expected.get(id);
        if (source) {
          if (!doc) missing++;
          if (!isDeepStrictEqual(doc, source)) replace.push(source);
        } else if (doc) stale.add(id);
      }
    }
    return { replace, missing, remove: [...stale] };
  }
  const { replace, missing, remove } = await compare();
  const records = [...expected.keys()].filter(key => key.startsWith("record_")).length;
  const summary = {
    expected: expected.size, records, intros: expected.size - records, missing,
    changed: replace.length - missing, remove, applied: false,
  };
  if (apply !== true || (!replace.length && !remove.length)) return summary;
  async function wait(task: { taskUid: number }) {
    const done = await client.tasks.waitForTask(task.taskUid, { timeout: 120000 });
    if (done.status !== "succeeded") throw Error(done.error?.message || "Quran index repair failed");
  }
  for (const batch of batches(replace))
    for (const docs of documentBatches(batch)) await wait(await index.addDocuments(docs, { primaryKey: "id" }));
  for (const ids of batches(remove)) await wait(await index.deleteDocuments(ids));
  const remaining = await compare();
  if (remaining.replace.length || remaining.remove.length)
    throw Error(`Quran index verification failed for surahs ${first}–${last}: ${remaining.replace.length} missing or changed, ${remaining.remove.length} extra`);
  return { ...summary, applied: true };
}
