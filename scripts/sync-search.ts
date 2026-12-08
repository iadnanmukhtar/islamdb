import { wallFilterFields, wallSortFields } from "../server/features/community/articleCardFields.js";
import { indexFields, toIndexDocument } from "../server/features/search/indexDocument.js";
import { attachIndexGrades } from "../server/features/hadith/gradeIndex.js";
import { settings } from "./config.js";
import { randomUUID, createHash } from "node:crypto";
import { pool, rows } from "../server/db.js";
import {
  indexName,
  searchClient,
  type Document,
} from "../server/features/search/searchService.js";
import { acquirePublicationLock } from "../server/features/community/communityIndex.js";
import { sources } from "../server/features/search/sources.js";

const meili = searchClient("write");
const sample = process.argv.includes("--sample");
if (process.argv.slice(2).some((v) => v !== "--sample"))
  throw new Error("Usage: npm run sync:search -- [--sample]");
const target = sample ? indexName + "_sample" : indexName;
const staging = target + "_build_" + randomUUID().replaceAll("-", "");
const batchSize = settings.search.batchSize;
async function done(task: PromiseLike<{ taskUid: number }>) {
  const t = await meili.tasks.waitForTask((await task).taskUid, {
    timeout: 3600000,
    interval: 100,
  });
  if (t.status !== "succeeded") throw new Error(t.error?.message || t.status);
}
async function main() {
  const lock = await pool.getConnection();
  const key = createHash("sha256")
    .update("islamdb/search/" + target)
    .digest("hex");
  let created = false,
    swapSubmitted = false;
  try {
    const [acquired] = await lock.query<import("mysql2").RowDataPacket[]>(
      "SELECT GET_LOCK(?,0) ok",
      [key],
    );
    if (!acquired[0].ok)
      throw new Error("A rebuild is already running for this index");
    await done(meili.createIndex(staging, { primaryKey: "id" }));
    created = true;
    const index = meili.index<Document>(staging);
    await done(
      index.updateSettings({
        searchableAttributes: ["title", "normalized_text"],
        filterableAttributes: ["corpus", "book", "category", ...wallFilterFields],
        sortableAttributes: wallSortFields,
        displayedAttributes: ["*"],
      }),
    );
    let pending: number[] = [];
    async function drain() {
      if (!pending.length) return;
      const last = pending.pop()!;
      await done(Promise.resolve({ taskUid: last }));
      for (const id of pending) {
        const task = await meili.tasks.getTask(id);
        if (task.status !== "succeeded")
          throw new Error(task.error?.message || task.status);
      }
      pending = [];
    }
    async function enqueue(docs: Document[]) {
      pending.push((await index.addDocuments(docs)).taskUid);
      if (pending.length >= 16) await drain();
    }
    for (const [name, s] of Object.entries(sources)) {
      // Articles are the final source. Hold the publication lock through the swap,
      // so a concurrent publish reaches the generation that will serve queries.
      if (name === "article") await acquirePublicationLock(lock, target);
      let count = 0;
      const predicates =
        sample && name === "record"
          ? ["b.type='quran'", "b.type='hadith'", "b.type='sirah'"]
          : sample && name === "commentary"
            ? ["b.type='tafsir'", "b.type='trans'"]
            : ["TRUE"];
      for (const predicate of predicates) {
        let cursor = "0";
        const limit = sample ? Math.min(12, batchSize) : batchSize;
        do {
          const batch = await rows(
            `SELECT STRAIGHT_JOIN ${s.id} sourceId,${indexFields(name, s.fields)} FROM ${s.from}
          WHERE ${s.id}>? AND (${s.where}) AND (${predicate}) ORDER BY ${s.id} LIMIT ${limit}`,
            [cursor],
          );
          if (!batch.length) break;
          await attachIndexGrades(batch);
          let docs: Document[] = [],
            bytes = 0;
          for (const row of batch) {
            const doc = toIndexDocument(name, row),
              size = Buffer.byteLength(JSON.stringify(doc));
            if (bytes + size > 4 * 1024 * 1024 && docs.length) {
              await enqueue(docs);
              docs = [];
              bytes = 0;
            }
            docs.push(doc);
            bytes += size;
          }
          await enqueue(docs);
          count += batch.length;
          cursor = String(batch.at(-1)!.sourceId);
          if (batch.length < limit) break;
        } while (!sample);
      }
      await drain();
      console.log(name, count);
    }
    try {
      await meili.getIndex(target);
    } catch (e) {
      if (
        (e as { cause?: { code?: string } }).cause?.code !== "index_not_found"
      )
        throw e;
      await done(meili.createIndex(target, { primaryKey: "id" }));
    }
    const marker = "generation_" + randomUUID().replaceAll("-", "");
    await done(meili.index(staging).addDocuments([{ id: marker }]));
    swapSubmitted = true;
    await meili.swapIndexes([{ indexes: [target, staging], rename: false }]);
    // Swap tasks have no index UID and are invisible to an index-scoped key.
    // Read the unique generation marker through the live name before cleanup.
    const deadline = Date.now() + 120000;
    for (;;) {
      try {
        await meili.index(target).getDocument(marker);
        break;
      } catch (error) {
        if ((error as { cause?: { code?: string } }).cause?.code !== "document_not_found" || Date.now() >= deadline) throw error;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }
    await done(meili.index(target).deleteDocument(marker));
    await done(meili.deleteIndex(staging));
    created = false;
    console.log("Published", target);
  } finally {
    // Once a swap is in flight an unknown task outcome needs inspection before cleanup.
    try {
      if (created && !swapSubmitted) await done(meili.deleteIndex(staging));
    } finally {
      lock.destroy();
    }
  }
}
try {
  await main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await pool.end();
}
