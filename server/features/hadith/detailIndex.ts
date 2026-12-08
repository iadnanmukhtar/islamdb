import { createHash } from "node:crypto";
import { join } from "node:path";
import { settings } from "../../db.js";
import { openCorpus } from "../../http/corpusStore.js";
import { corpusLifetime } from "../../http/corpusCache.js";
import { queryRequest } from "../../slowQuery.js";
import { readerBodyTags } from "../../../shared/reader-body-tags.js";
import { indexName, searchClient } from "../search/client.js";

type Part = "detail" | "similar";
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
export async function readHadithIndex<T>(alias: string, num: string, part: Part): Promise<T | undefined> {
  try {
    const index = searchClient("write", 500).index<Entry>(collection);
    const before = await revision();
    const doc = await index.getDocument(idFor(before.token, alias, num, part));
    if (!(doc.saved > Date.now() - corpusLifetime)) return;
    const now = await revision(doc.tags);
    if (now.token === doc.revision.token && now.generation === doc.revision.generation &&
        now.changed <= doc.revision.edit) {
      const payload = JSON.parse(doc.payload) as T;
      const request = queryRequest.getStore();
      if (request) request.indexedUntil = Math.min(request.indexedUntil ?? Infinity, doc.saved + corpusLifetime);
      return payload;
    }
  } catch {
    // A missing, incompatible or unavailable document uses the ordinary reader.
  }
}

export const startHadithSnapshot = () => revision();

export async function publishHadithParts(alias: string, num: string, stamp: Revision,
  parts: Partial<Record<Part, unknown>>) {
  const docs = (Object.entries(parts) as [Part, unknown][]).map(([part, data]) => {
    const tags = readerBodyTags(data);
    if (part === "similar") tags.push("item:" + (data as {parentId: number}).parentId);
    return { id: idFor(stamp.token, alias, num, part), revision: stamp, saved: Date.now(),
      tags, payload: JSON.stringify(data) };
  });
  const client = searchClient("write");
  const task = await client.index(collection).addDocuments(docs, {primaryKey:"id"});
  const done = await client.tasks.waitForTask(task, {timeout:30000, interval:100});
  if (done.status !== "succeeded") throw Error(done.error?.message || done.status);
}

export async function prepareHadithIndex() {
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
export async function indexedHadithPart<T>(alias: string, num: string, part: Part,
  load: () => Promise<T>, eligible: (data: T) => boolean = () => true) {
  const request = queryRequest.getStore();
  if (request?.freshReader || request?.flushKeys || request?.skipHadithIndex) return load();
  const hit = await readHadithIndex<T>(alias, num, part);
  if (hit !== undefined) return hit;
  const stamp = !writing && Date.now() >= retryWriteAfter ? await revision().catch(() => undefined) : undefined;
  const data = await load();
  if (stamp && !writing && Date.now() >= retryWriteAfter && eligible(data)) {
    writing = true;
    void (async () => {
      try {
        if (!prepared) {
          await prepareHadithIndex();
          prepared = true;
        }
        await publishHadithParts(alias, num, stamp, { [part]: data });
      } catch (error) {
        retryWriteAfter = Date.now() + 60000;
        console.warn("Hadith reader index write deferred", error instanceof Error ? error.name : "Error");
      } finally { writing = false; }
    })();
  }
  return data;
}
