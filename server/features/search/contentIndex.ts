import { contentEditTags, searchIndexTag } from "../../../shared/reader-body-tags.js";
import type { EditQueries } from "../../editTransaction.js";
import { bodyIndexScope, bodyEditTags } from "./bodyEdit.js";
import virtualHadithSnapshot from "../hadith/services/VirtualHadithSnapshot.js";
import sharhBooks from "../sharh/services/SharhBooks.js";
import model from "../library/services/Model.js";
import { documentBatches, indexDocumentsById, indexedVirtualOwners } from "./indexDocuments.js";
import { gradeDocumentId } from "../hadith/gradeIndex.js";
import { forgetReaderEdit, invalidateReaderCache, publishReaderEdit } from "../../http/readerCache.js";
import { createHash, randomUUID } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { logFailure } from "../../logFailure.js";
import { pool, rows } from "../../db.js";
import { indexName, searchClient, type Document } from "./searchService.js";
import { editScope, combineScopes, type EditScope } from "./editScope.js";

let ready: Promise<unknown> | undefined;
export function prepareEditIndex() {
  return (ready ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS islamdb_content_index_jobs (
    id CHAR(36) PRIMARY KEY, scope LONGTEXT NOT NULL, created TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`,
    )
    .catch((e) => {
      ready = undefined;
      throw e;
    }));
}
type EditSelector = {
  kind: string;
  id: string;
  structural?: boolean;
  bodyOnly?: boolean;
  stableNavigation?: boolean;
  relatedReports?: string[];
  reloadCatalog?: boolean;
  refreshSubdivisions?: boolean;
  reloadSurahs?: boolean;
};

const insertJob = "INSERT INTO islamdb_content_index_jobs(id,scope) VALUES(?,?)";

async function queueTaggedRefresh(write: EditQueries["write"], cacheTags: string[], communityPostId?: string) {
  const id = randomUUID();
  await write(insertJob, [id, JSON.stringify({ cacheTags, communityPostId })]);
  return id;
}

export function queueSimilarityRefresh(write: EditQueries["write"], reports: Set<number>) {
  return queueTaggedRefresh(write, Array.from(reports, report => "item:" + report));
}

export function queueCommunityIndex(write: EditQueries["write"], postId: number | string, article: boolean) {
  return queueTaggedRefresh(write, [article ? "community:articles" : searchIndexTag], String(postId));
}

export async function queueEditIndex(
  conn: Pick<PoolConnection, "execute">,
  scope: EditScope,
  selector?: EditSelector,
  cachePublished = false,
) {
  const id = randomUUID();
  await conn.execute(
    insertJob,
    [id, JSON.stringify(selector ? { before: scope, selector, cachePublished,
      ...(selector.kind === "reading" && { cacheTags: ["quran:reading-names"] }) } : scope)],
  );
  return id;
}
// Serialize the save and recovery paths on the durable job, including the
// case where recovery finishes before the original request resumes.
async function publishJob(conn: PoolConnection, job: string) {
  await conn.beginTransaction();
  try {
    const [rows] = await conn.execute<RowDataPacket[]>(
      "SELECT scope FROM islamdb_content_index_jobs WHERE id=? FOR UPDATE", [job]);
    const payload = rows.length ? JSON.parse(rows[0].scope) : undefined;
    if (payload && !payload.cachePublished) {
      const selector: EditSelector | undefined = payload.selector;
      // A reader rebuilding immediately after eviction must see updated metadata.
      // Keep these steps on the job so recovery repeats a failed local refresh.
      if (selector?.reloadCatalog) {
        const { refreshBookCatalog } = await import("../library/books.js");
        await refreshBookCatalog();
      }
      if (selector?.refreshSubdivisions) {
        const { default: divisions } = await import("../quran/services/QuranTocSubdivisions.js");
        divisions.invalidateAll();
      }
      if (selector?.kind === "quranPassages") {
        const { default: mushaf } = await import("../quran/services/QuranMushaf.js");
        const { catalogChanged } = await import("../quran/editionStore.js");
        mushaf.invalidateMappings();
        await catalogChanged();
      }
      if (selector?.reloadSurahs) {
        const { default: surahs } = await import("../quran/services/Surahs.js");
        await surahs.load();
      }
      const grades = selector?.kind === "grades" ? payload.before as EditScope : undefined;
      const documents = grades?.record.map(gradeDocumentId);
      const tags = payload.cacheTags ?? (selector?.bodyOnly ? contentEditTags(bodyEditTags(selector.kind, selector.id), selector) : undefined);
      await publishReaderEdit(job, tags, documents);
      await conn.execute("UPDATE islamdb_content_index_jobs SET scope=JSON_SET(scope,'$.cachePublished',1) WHERE id=?", [job]);
    }
    await conn.commit();
    return payload;
  } catch (error) {
    await conn.rollback();
    throw error;
  }
}
export async function publishCommittedEdit(job: string) {
  const conn = await pool.getConnection();
  try {
    await publishJob(conn, job);
  } finally {
    conn.release();
  }
}

async function updateSearch(scope: EditScope, conn: PoolConnection, gradesOnly: boolean, bodyOnly: boolean) {
  const client = searchClient("write"),
    index = client.index<Document>(indexName);
  const snapshots = virtualHadithSnapshot;
  const virtualBooks = new Set<number>();
  // Structural edits retain both owners in scope.record. A note-only edit
  // starts with just the placement ID, so resolve its current owner here.
  const reports = new Set(scope.record);
  if (!gradesOnly) {
    // A queued placement-only job may run after its link has moved or disappeared.
    if (!reports.size && scope.virtual.length) {
      const prior = await indexedVirtualOwners(index, { ids: scope.virtual });
      for (const id of prior) reports.add(id);
    }
    for (let i = 0; i < scope.virtual.length; i += 500) {
      const ids = scope.virtual.slice(i, i + 500);
      const [placements] = await conn.execute<RowDataPacket[]>(
        `SELECT DISTINCT bookId,hadithId FROM hadiths_virtual WHERE id IN (${ids.map(() => "?")})`, ids);
      for (const row of placements) {
        virtualBooks.add(row.bookId);
        if (row.hadithId != null) reports.add(String(row.hadithId));
      }
    }
  }
  if (!bodyOnly && (scope.sharh.length || scope.headingSharh.length)) {
    const catalog = await sharhBooks.sync();
    if (catalog.created) await model.Library.reloadBooks();
  }
  for (const name of [
    "intro",
    "record",
    "commentary",
    "sharh",
    "headingSharh",
  ] as const) {
    const keys = name === "record" ? [...reports] : scope[name];
    for (let i = 0; i < keys.length; i += 100) {
      const batch = keys.slice(i, i + 100);
      const documents = await indexDocumentsById(conn, name, batch);
      const present = new Set(documents.map(doc => doc.sourceId));
      const removed = batch.filter(id => !present.has(id));
      const tasks = [];
      if (name === "commentary" && (removed.length || documents.some(doc => doc.studyOwner))) {
        // Replacing a passage may also remove or renumber study sections.
        const previous = await index.getDocuments({
          filter: "studyOwner IN " + JSON.stringify(batch), fields:["id"], limit:10000,
        });
        const next = new Set(documents.map(doc => doc.id));
        const stale = previous.results.map(doc => doc.id).filter(id => !next.has(id));
        if (stale.length) tasks.push(await index.deleteDocuments(stale));
      }
      for (const docs of documentBatches(documents))
        tasks.push(await index.addDocuments(docs, { primaryKey: "id" }));
      if (removed.length)
        tasks.push(
          await index.deleteDocuments(removed.map((id) => name + "_" + id)),
        );
      for (const task of tasks) {
        const done = await client.tasks.waitForTask(task, { timeout: 120000 });
        if (done.status !== "succeeded")
          throw Error("Content search update failed");
      }
    }
  }
  // A virtual book can lose its final member. Refresh its empty snapshot too.
  for (const id of scope.books) {
    const [books] = await conn.execute<RowDataPacket[]>(
      "SELECT id FROM books WHERE id=? AND books.virtual=1",
      [id],
    );
    if (books.length) virtualBooks.add(books[0].id);
  }
  for (const id of virtualBooks) await snapshots.refreshBook(Number(id));
}
export async function runEditIndex(id: string) {
  const conn = await pool.getConnection();
  try {
    // Share the generation lock with the full rebuild, including reads before submission.
    const key = createHash("sha256")
      .update("islamdb/search/" + indexName)
      .digest("hex");
    const [available] = await conn.execute<RowDataPacket[]>("SELECT GET_LOCK(?,0) ok", [id]);
    if (Number(available[0].ok) !== 1) return false;
    const payload = await publishJob(conn, id);
    if (payload?.communityPostId) {
      // Re-read the latest public snapshot under the publication lock, including
      // withdrawals. Evict results built while the search engine was catching up.
      const { syncPostOnConnection } = await import("../community/communityIndex.js");
      await syncPostOnConnection(conn, payload.communityPostId);
      await invalidateReaderCache(searchIndexTag);
    } else if (payload && !payload.cacheTags) {
      // Reader freshness must recover even when a full search rebuild owns
      // the index lock or Meilisearch is down.
      const [locked] = await conn.execute<RowDataPacket[]>("SELECT GET_LOCK(?,0) ok", [key]);
      if (Number(locked[0].ok) !== 1) return false;
      const bodyOnly = payload.selector?.bodyOnly === true;
      if (payload.selector?.kind === "studyReading") {
        const { readingDocuments } = await import("./studyDocuments.js");
        const [surah, ayah] = payload.selector.id.split(":").map(Number);
        const documents = [];
        for await (const doc of readingDocuments(surah, ayah, ayah)) documents.push(doc);
        const client = searchClient("write");
        const task = await client.index(indexName).addDocuments(documents);
        const result = await client.tasks.waitForTask(task.taskUid, {timeout:120000});
        if (result.status !== "succeeded") throw Error("Qiraat indexing failed");
      } else if (payload.selector?.kind === "quranPassages") {
        // A passage save includes its neighbors. Keep this durable job until
        // Meili confirms the repaired documents by readback under the same lock.
        const { repairPassageIndex } = await import("./passageIntegrity.js");
        await repairPassageIndex(conn, Number(payload.selector.id), payload.before.intro);
      } else {
        const scope = bodyOnly ? await bodyIndexScope(payload.selector.kind, payload.selector.id) : payload.selector
          ? combineScopes(
              payload.before,
              await editScope(
                payload.selector.kind,
                payload.selector.id,
                payload.selector.structural ?? true,
                payload.selector.relatedReports || [],
              ),
            )
          : payload;
        await updateSearch(scope, conn, payload.selector?.kind === "grades", bodyOnly);
      }
      await invalidateReaderCache(bodyOnly || payload.selector?.kind === "studyReading" ? searchIndexTag : undefined);
    }
    if (payload) {
      await forgetReaderEdit(id);
      await conn.execute("DELETE FROM islamdb_content_index_jobs WHERE id=?", [
        id,
      ]);
    }
    return true;
  } catch (e) {
    await conn
      .execute(
        "UPDATE islamdb_content_index_jobs SET created=CURRENT_TIMESTAMP WHERE id=?",
        [id],
      )
      .catch(() => {});
    logFailure("Content reindex pending", e, { jobId: id });
    return false;
  } finally {
    conn.destroy();
  }
}
// Process newly committed jobs serially. The durable worker also recovers
// jobs interrupted by a restart or deferred by another index writer.
const recentJobs = new Set<string>();
let draining = false;
export function scheduleEditIndex(id: string) {
  recentJobs.add(id);
  if (draining) return;
  draining = true;
  void (async () => {
    try {
      for (const job of recentJobs) {
        recentJobs.delete(job);
        try {
          await runEditIndex(job);
        } catch (error) {
          logFailure("Content reindex deferred", error, { jobId: job });
        }
      }
    } finally {
      draining = false;
    }
  })();
}

export function startEditIndexWorker() {
  let busy = false;
  async function recover() {
    if (busy) return;
    busy = true;
    try {
      const pending = await rows(
        "SELECT id FROM islamdb_content_index_jobs ORDER BY created,id LIMIT 32",
      );
      if (pending[0]) {
        const { initialize } = await import("../study/studyGateway.js");
        await initialize();
        for (const job of pending) await runEditIndex(job.id);
      }
    } catch (e) {
      if ((e as { code?: string }).code !== "ER_NO_SUCH_TABLE")
        logFailure("Content reindex worker unavailable", e);
    } finally {
      busy = false;
    }
  }
  void recover();
  const timer = setInterval(recover, 60000);
  timer.unref();
  return () => clearInterval(timer);
}

// The legacy command owns its SQL transaction. Publish its recovery scope first,
// holding a connection-scoped lock so the worker only reads the committed result.
export async function withIndexIntent<T>(
  selector: EditSelector,
  before: EditScope,
  mutate: (publish: () => Promise<void>) => Promise<T>,
) {
  await prepareEditIndex();
  const conn = await pool.getConnection(),
    id = randomUUID();
  try {
    await conn.execute("SELECT GET_LOCK(?,0)", [id]);
    await conn.execute(
      insertJob,
      [id, JSON.stringify({ selector, before })],
    );
    return { id, result: await mutate(async () => { await publishJob(conn, id); }) };
  } finally {
    conn.destroy();
  }
}
