import { createHash } from "node:crypto";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { settings } from "../../db.js";
import { openCorpus } from "../../http/corpusStore.js";
import { corpusLifetime } from "../../http/corpusCache.js";
import { limitReaderExpiry, queryRequest } from "../../slowQuery.js";
import { readerBodyTags } from "../../../shared/reader-body-tags.js";
import { indexName, searchClient } from "../search/client.js";

type Part = "detail" | "similar" | "projection" | "membership" | "homeCard" |
  "tafsir" | "tafsirMembers" | "verseMembers" | "sharh" | "sharhContext" | "sharhChoices" | "sharhSequence";
type Revision = { token: string; generation: number; edit: number };
type Entry = { id: string; revision: Revision; saved: number; tags: string[]; payload: string };
const collection = indexName + "_hadith_reader_v1";
const idFor = (token: string, alias: string, num: string, part: Part) =>
  createHash("sha256").update(JSON.stringify([token, alias, num, part])).digest("hex");

async function revision(tags: string[] = []) {
  const db = await openCorpus(join(settings.publication.stateDir, "cache"));
  return (await db.read<Revision & { changed: number }>(`SELECT token,generation,
    COALESCE((SELECT seq FROM sqlite_sequence WHERE name='corpus_edits'),0) edit,
    COALESCE((SELECT MAX(e.seq) FROM json_each(?) t JOIN corpus_edits e ON e.tag=t.value),0) changed
    FROM reader_state JOIN reader_index_identity USING(id) WHERE id=1`, [JSON.stringify(tags)]))!;
}

// A snapshot is valid only in the store that observed its build. A concurrent
// edit can make an older write arrive last, but cannot make it valid again.
export async function readReaderIndex<T>(alias: string, num: string, part: Part, stamp?: Revision): Promise<T | undefined> {
  try {
    const index = searchClient("write", 500).index<Entry>(collection);
    const before = stamp ?? await revision();
    const doc = await index.getDocument(idFor(before.token, alias, num, part));
    if (!(doc.saved > Date.now() - corpusLifetime)) return;
    const now = await revision(doc.tags);
    const checkEveryEdit = part === "projection" || part === "sharh" && !doc.tags.includes("reader:sharh-membership");
    if (now.token === doc.revision.token && now.generation === doc.revision.generation &&
        (checkEveryEdit ? now.edit : now.changed) <= doc.revision.edit) {
      const payload = JSON.parse(doc.payload) as T;
      limitReaderExpiry(doc.saved + corpusLifetime);
      return payload;
    }
  } catch {
    // A missing, incompatible or unavailable document uses the ordinary reader.
  }
}

export const startReaderSnapshot = () => revision();

export async function publishReaderParts(alias: string, num: string, stamp: Revision,
  parts: Partial<Record<Part, unknown>>) {
  return writeDocuments(partDocuments(alias, num, stamp, parts));
}

function partDocuments(alias: string, num: string, stamp: Revision, parts: Partial<Record<Part, unknown>>) {
  return (Object.entries(parts) as [Part, unknown][]).map(([part, data]) => {
    const tags = part === "projection" ? [] : part === "membership" ? ["reader:content-edit"] : readerBodyTags(data,
      part === "tafsirMembers" ? ["tafsir-members"] : part === "verseMembers" ? ["verse-members"] : []);
    if (part === "sharhChoices" || part === "sharhSequence") tags.push("reader:sharh-membership");
    if (part === "homeCard") tags.push("item:" + num);
    if (part === "similar") tags.push("item:" + (data as {parentId: number}).parentId);
    return { id: idFor(stamp.token, alias, num, part), revision: stamp, saved: Date.now(),
      tags, payload: JSON.stringify(data) };
  });
}

export function publishHomeCards(stamp: Revision, cards: ReadonlyArray<Record<string, unknown>>) {
  return writeDocuments(cards.flatMap(card => partDocuments("home-card", String(card.id), stamp, {homeCard:card})));
}

function rowDocuments<T>(view: string, stamp: Revision, rows: T[], rowId: (row: T) => string) {
  return rows.map(row => ({id:idFor(stamp.token,view,rowId(row),"projection"), saved:Date.now(),
    revision:stamp, tags:[], payload:JSON.stringify(row)}));
}

async function writeDocuments(docs: Entry[]) {
  const client = searchClient("write");
  const task = await client.index(collection).addDocuments(docs, {primaryKey:"id"});
  const done = await client.tasks.waitForTask(task, {timeout:30000, interval:100});
  if (done.status !== "succeeded") throw Error(done.error?.message || done.status);
}

export async function prepareReaderIndex() {
  const client = searchClient("write");
  const task = await client.index(collection).updateSettings({
    searchableAttributes: ["id"], displayedAttributes: ["*"],
  });
  const done = await client.tasks.waitForTask(task, {timeout:60000, interval:100});
  if (done.status !== "succeeded") throw Error(done.error?.message || done.status);
}

// Index writes stay off the response path. At most one background write per
// process can be outstanding, even if a crawler requests entirely cold URLs.
let writing = false;
let retryWriteAfter = 0;
let prepared = false;
const builds = new Map<string, Promise<{data: unknown; until?: number}>>();
export async function indexedReaderPart<T>(alias: string, num: string, part: Part,
  load: () => Promise<T>, eligible: (data: T) => boolean = () => true, buildVariant?: number) {
  const request = queryRequest.getStore();
  if (request?.freshReader || request?.flushKeys || request?.skipReaderIndex) return load();
  const stamp = request?.prebuildReaderIndex ? await revision() : await revision().catch(() => undefined);
  if (!stamp) return load();
  const hit = await readReaderIndex<T>(alias, num, part, stamp);
  if (hit !== undefined) return hit;

  // Requests that start after an edit must never join a pre-edit build.
  // A prebuild must await publication. A normal reader only waits for the data.
  const key = JSON.stringify([stamp.token, stamp.generation, stamp.edit, alias, num, part, buildVariant, !!request?.prebuildReaderIndex]);
  let pending = builds.get(key);
  if (!pending) {
    const context = {...request, url:request?.url ?? null, prebuildReaderIndex:false,
      readerCache:request && (request.readerCache ??= [])};
    pending = queryRequest.run(context, async () => {
      const data = await load();
      if (eligible(data)) {
        const docs = partDocuments(alias, num, stamp, { [part]: data });
        if (context.indexedUntil !== undefined) docs[0].saved = Math.min(docs[0].saved, context.indexedUntil - corpusLifetime);
        if (request?.prebuildReaderIndex) await writeDocuments(docs);
        else enqueue(docs);
      }
      return {data, until:context.indexedUntil};
    }).finally(() => builds.delete(key));
    builds.set(key, pending);
  }
  const result = await pending;
  limitReaderExpiry(result.until, request);
  return result.data as T;
}

// Keep each row projection together. Limit the extra payload combined in a task,
// while still allowing an existing large projection to publish on its own.
const batchPayloadLimit = 4 * 1024 * 1024;
const pendingWrites: { docs: Entry[]; bytes: number }[] = [];
function enqueue(docs: Entry[]) {
  if (Date.now() < retryWriteAfter || pendingWrites.length >= 16) return;
  pendingWrites.push({docs, bytes: docs.reduce((sum, doc) => sum + Buffer.byteLength(doc.payload), 0)});
  if (writing) return;
  writing = true;
  void (async () => {
    try {
      if (!prepared) {
        await prepareReaderIndex();
        prepared = true;
      }
      while (pendingWrites.length) {
        await delay(1000);
        const first = pendingWrites.shift()!;
        const groups = [first];
        let bytes = first.bytes;
        while (pendingWrites.length && bytes + pendingWrites[0].bytes <= batchPayloadLimit) {
          const next = pendingWrites.shift()!;
          groups.push(next);
          bytes += next.bytes;
        }
        await writeDocuments(groups.flatMap(group => group.docs));
      }
    } catch (error) {
      pendingWrites.length = 0;
      retryWriteAfter = Date.now() + 60000;
      console.warn("Reader index write deferred", error instanceof Error ? error.name : "Error");
    } finally { writing = false; }
  })();
}

// Shared public rows only. Keep the caller's selection, ordering and account data outside Meili.
export async function indexedReaderRows<T>(view: string, ids: string[], load: (ids: string[]) => Promise<T[]>,
  rowId: (row: T) => string, publishable: (row: T) => boolean = () => true) {
  const request = queryRequest.getStore();
  if (!ids.length) return [];
  if (request?.freshReader || request?.flushKeys || request?.skipReaderIndex) return load(ids);
  const stamp = await revision().catch(() => undefined);
  if (!stamp) return load(ids);
  const keys = new Map([...new Set(ids)].map(id => [idFor(stamp.token, view, id, "projection"), id]));
  const found = new Map<string,T>();
  try {
    const index = searchClient("write", 500).index<Entry>(collection);
    const {results} = await index.getDocuments({ids: [...keys.keys()], filter: [], limit: keys.size});
    const now = await revision();
    for (const doc of results) {
      const id = keys.get(doc.id);
      if (!id || !(doc.saved > Date.now() - corpusLifetime) || now.token !== doc.revision.token ||
          now.generation !== doc.revision.generation || now.edit !== doc.revision.edit) continue;
      found.set(id, JSON.parse(doc.payload));
      limitReaderExpiry(doc.saved + corpusLifetime, request);
    }
  } catch { /* Hydrate missing rows in one SQL query. */ }
  const missing = [...keys.values()].filter(id => !found.has(id));
  if (missing.length) {
    const rows = await load(missing);
    // Serialize before returning. Callers can decorate or redact the returned rows.
    for (const row of rows) found.set(rowId(row),row);
    const docs = rowDocuments(view, stamp, rows.filter(publishable), rowId);
    if (docs.length) enqueue(docs);
  }
  return [...keys.values()].flatMap(id => found.has(id) ? [found.get(id)!] : []);
}
