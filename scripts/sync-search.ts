import { syncBookOrdinals } from "./search-ordinals.js";
import { studyDocuments } from "../server/features/search/studyDocuments.js";
import { buildIndexDocuments, documentBatches } from "../server/features/search/indexDocuments.js";
import { checkPassageIndex, passageRevision } from "../server/features/search/passageIntegrity.js";
import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";
import { searchIndexSettings } from "../server/features/search/hadithIndex.js";
import { settings } from "./config.js";
import { randomUUID, createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool, rows } from "../server/db.js";
import { hasDatabaseCode } from "../server/dbErrors.js";
import {
  indexName,
  searchClient,
  type Document,
} from "../server/features/search/searchService.js";
import { acquirePublicationLock } from "../server/features/community/communityIndex.js";
import { indexSources } from "../server/features/search/sources.js";

// Admin edits hold their own job lock and the index lock on the same
// connection. A pending job alone doesn't identify the active writer.
async function indexWriter(conn: PoolConnection, key: string) {
  const [[{ owner }]] = await conn.query<RowDataPacket[]>("SELECT IS_USED_LOCK(?) owner", [key]);
  if (owner == null) return;
  try {
    const [[job]] = await conn.query<RowDataPacket[]>(
      `SELECT id,JSON_UNQUOTE(JSON_EXTRACT(scope,'$.selector.kind')) kind,
        JSON_UNQUOTE(JSON_EXTRACT(scope,'$.selector.id')) item
       FROM islamdb_content_index_jobs WHERE IS_USED_LOCK(id)=? LIMIT 1`, [owner]);
    if (job) {
      const label = [job.kind, job.item].filter(Boolean).join(" ");
      return { edit: true, description: `admin update ${label} (job ${job.id})` };
    }
  } catch (error) {
    if (!hasDatabaseCode(error, "ER_NO_SUCH_TABLE")) throw error;
  }
  return { edit: false, description: `another index operation (connection ${owner})` };
}

async function acquireRebuildLock(conn: PoolConnection, key: string, target: string, wait: boolean) {
  let timeout = 0;
  for (;;) {
    const [[{ ok }]] = await conn.query<RowDataPacket[]>("SELECT GET_LOCK(?,?) ok", [key, timeout]);
    if (Number(ok) === 1) return;
    if (ok == null) throw new Error("Could not acquire the search lock for " + target);
    const writer = await indexWriter(conn, key);
    if (!writer) continue; // Released between the attempt and the status query.
    if (!writer.edit || !wait) {
      const hint = writer.edit ? " Use --wait-for-edits to wait." : "";
      throw new Error(`${target} is busy with ${writer.description}.${hint} No rebuild started.`);
    }
    console.log(new Date().toISOString(), target, "waiting for", writer.description);
    timeout = 15;
  }
}

export async function syncSearch(args: string[]) {
  const wait = args[0] === "--wait-for-edits";
  if (wait) args = args.slice(1);
  const status = !wait && args.length === 1 && args[0] === "--status";
  const sample = !wait && args.length === 1 && args[0] === "--sample";
  const dropFirst = args.length === 2 && args[0] === "--drop-first" && args[1] === indexName;
  const ordinals = args[0] === "--book-ordinals" &&
    (args.length === 1 || (args.length === 2 && args[1] === "--dry-run"));
  if (args.length && !status && !sample && !dropFirst && !ordinals)
    throw new Error("Usage: npm run sync:search -- [--status | --sample | [--wait-for-edits] [--book-ordinals [--dry-run] | --drop-first <configured index name>]]");
  const target = sample ? indexName + "_sample" : indexName;
  const key = createHash("sha256").update("islamdb/search/" + target).digest("hex");
  if (status) {
    const conn = await pool.getConnection();
    try {
      const writer = await indexWriter(conn, key);
      console.log(target, writer ? "busy with " + writer.description : "index lock is free");
    } finally {
      conn.release();
    }
    return;
  }
  const meili = searchClient("write");
  const staging = target + "_build_" + randomUUID().replaceAll("-", "");
  const batchSize = settings.search.batchSize;
  async function done(task: PromiseLike<{ taskUid: number }>) {
    const { taskUid } = await task;
    if (ordinals) console.log("Waiting for task", taskUid);
    const t = await meili.tasks.waitForTask(taskUid, {
      timeout: 3600000,
      interval: 500,
    });
    if (t.status !== "succeeded") throw new Error(t.error?.message || t.status);
  }
  async function targetExists() {
    try {
      await meili.getIndex(target);
      return true;
    } catch (e) {
      if ((e as { cause?: { code?: string } }).cause?.code !== "index_not_found") throw e;
      return false;
    }
  }
  const lock = await pool.getConnection();
  const verifyPassages = () => checkPassageIndex(lock, 1, CANONICAL_AYAH_COUNTS.length, [], true, staging);
  let verifiedRevision: string | undefined;
  let created = false,
    holdingRevision = false,
    swapSubmitted = false;
  try {
    await acquireRebuildLock(lock, key, target, wait);
    if (ordinals) {
      const index = await meili.getIndex<Document>(target);
      return await syncBookOrdinals(index, args[1] === "--dry-run", done);
    }
    const retireTarget = dropFirst && await targetExists();
    console.log("Building", staging);
    if (retireTarget) console.log("Will delete", target, "after verifying the first batch.");
    await done(meili.createIndex(staging, { primaryKey: "id" }));
    created = true;
    const index = meili.index<Document>(staging);
    const defaultRules = await index.getRankingRules();
    await done(index.updateSettings(await searchIndexSettings(defaultRules)));
    const pending: number[] = [];
    let total = 0;
    async function drain(name: string, count: number) {
      if (!pending.length) return;
      const last = pending.pop()!;
      const waiting = setInterval(() => {
        console.log(new Date().toISOString(), name, "waiting for Meilisearch task", last);
      }, 30000);
      try {
        await done(Promise.resolve({ taskUid: last }));
        for (const id of pending) {
          const task = await meili.tasks.getTask(id);
          if (task.status !== "succeeded")
            throw new Error(task.error?.message || task.status);
        }
      } finally {
        clearInterval(waiting);
      }
      pending.length = 0;
      console.log(new Date().toISOString(), name, count, "indexed,", total, "total");
    }
    async function enqueue(name: string, count: number, docs: Document[]) {
      const firstBatch = retireTarget && total === 0;
      pending.push((await index.addDocuments(docs)).taskUid);
      total += docs.length;
      if (firstBatch || pending.length >= 16) await drain(name, count);
      if (firstBatch) {
        // Verify a staged document before giving up the serving copy. Hold
        // the same rebuild lock from the initial read through publication.
        const first = await index.getDocument(docs[0].id);
        if (first.id !== docs[0].id) throw new Error("Could not verify the first staging document");
        console.log("Deleting", target, "to free space. Search will be unavailable until publication.");
        await done(meili.deleteIndex(target));
      }
    }
    for (const [name, s] of Object.entries(indexSources)) {
      // Articles are the final source. Hold the publication lock through the swap,
      // so a concurrent publish reaches the generation that will serve queries.
      if (name === "article") {
        // Verify the complete Quran after all records and introductions have
        // drained, before holding up article publishers for the final swap.
        if (!sample) {
          verifiedRevision = await passageRevision(lock);
          await verifyPassages();
        }
        // Shared passages have already been split by the commentary projector.
        const sampleRefs = new Set(["1:2", "1:3", "1:5", "2:5", "2:255", "4:137", "10:41"]);
        const studyIds = new Set<string>();
        let buffer: Document[] = [];
        async function flushStudy() {
          for (const docs of documentBatches(buffer)) await enqueue("study", studyIds.size, docs);
          buffer = [];
        }
        for await (const doc of studyDocuments()) {
          if (sample && !doc.references.some(ref => sampleRefs.has(ref))) continue;
          if (studyIds.has(doc.id)) throw Error("Duplicate study entry " + doc.id);
          studyIds.add(doc.id);
          buffer.push(doc);
          if (buffer.length >= batchSize) await flushStudy();
        }
        await flushStudy();
        await drain("study", studyIds.size);
        await acquirePublicationLock(lock, target);
      }
      let count = 0;
      const predicates =
        sample && name === "record"
          ? ["b.type='quran'", "b.type='hadith'", "b.type='sirah'"]
          : sample && name === "commentary"
            ? ["b.type='tafsir'", "b.type='trans'", "b.alias='irab-al-quran' AND (c.surah=1 OR (c.surah=4 AND c.ayahFrom=137))"]
            : ["TRUE"];
      for (const predicate of predicates) {
        let cursor = "0";
        const limit = sample ? Math.min(12, batchSize) : batchSize;
        do {
          const batch = await rows(
            `SELECT STRAIGHT_JOIN ${s.id} sourceId,${s.fields} FROM ${s.from}
          WHERE ${s.id}>? AND (${s.where}) AND (${predicate}) ORDER BY ${s.id} LIMIT ${limit}`,
            [cursor],
          );
          if (!batch.length) break;
          const documents = await buildIndexDocuments(name, batch);
          for (const docs of documentBatches(documents)) {
            count += docs.length;
            await enqueue(name, count, docs);
          }
          cursor = String(batch.at(-1)!.sourceId);
          if (batch.length < limit) break;
        } while (!sample);
      }
      if (name === "record" && !count) throw new Error("No source records found. Refusing to replace " + target);
      await drain(name, count);
      console.log(name, count, "complete");
    }
    if (!await targetExists()) {
      await done(meili.createIndex(target, { primaryKey: "id" }));
    }
    const marker = "generation_" + randomUUID().replaceAll("-", "");
    await done(meili.index(staging).addDocuments([{ id: marker }]));
    if (!sample) {
      // Passage saves lock this book row for update. Pin the verified revision
      // through the live marker read, rechecking if an edit committed meanwhile.
      await lock.beginTransaction();
      holdingRevision = true;
      if (await passageRevision(lock, true) !== verifiedRevision) await verifyPassages();
    }
    swapSubmitted = true;
    await meili.swapIndexes([{ indexes: [target, staging], rename: false }]);
    // Swap tasks have no index UID and are invisible to an index-scoped key.
    // Read the unique generation marker through the live name before cleanup.
    const deadline = Date.now() + 120000;
    for (;;) {
      try {
        const live = await meili.index(target).getDocument(marker);
        if (live.id !== marker) throw new Error("Unexpected search generation marker for " + target);
        break;
      } catch (error) {
        if ((error as { cause?: { code?: string } }).cause?.code !== "document_not_found" || Date.now() >= deadline) throw error;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }
    if (holdingRevision) {
      await lock.commit();
      holdingRevision = false;
    }
    await done(meili.index(target).deleteDocument(marker));
    await done(meili.deleteIndex(staging));
    created = false;
    console.log("Published", target);
  } finally {
    // Once a swap is in flight an unknown task outcome needs inspection before cleanup.
    try {
      if (holdingRevision) await lock.rollback();
      if (created && !swapSubmitted) await done(meili.deleteIndex(staging));
    } finally {
      lock.destroy();
    }
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await syncSearch(process.argv.slice(2));
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
