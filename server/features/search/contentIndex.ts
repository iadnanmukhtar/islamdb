import { bodyIndexScope, bodyTag } from "./bodyEdit.js";
import virtualHadithSnapshot from "../hadith/services/VirtualHadithSnapshot.js";
import sharhBooks from "../sharh/services/SharhBooks.js";
import model from "../library/services/Model.js";
import { attachIndexGrades } from "../hadith/gradeIndex.js";
import { invalidateReaderCache } from "../../http/readerCache.js";
import { createHash, randomUUID } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { logFailure } from "../../logFailure.js";
import { pool, rows } from "../../db.js";
import { indexName, searchClient, toDocument } from "./searchService.js";
import { sources } from "./sources.js";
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
export async function queueEditIndex(
  conn: Pick<PoolConnection, "execute">,
  scope: EditScope,
  selector?: { kind: string; id: string; structural: boolean; bodyOnly?: boolean; relatedReports?: string[] },
) {
  const id = randomUUID();
  await conn.execute(
    "INSERT INTO islamdb_content_index_jobs(id,scope) VALUES(?,?)",
    [id, JSON.stringify(selector ? { before: scope, selector } : scope)],
  );
  return id;
}
// The job is durable before cache publication. A worker can retry a failed
// invalidation without evicting a freshly rebuilt page after normal indexing.
export async function publishBodyEdit(job: string, kind: string, id: string) {
  await invalidateReaderCache(bodyTag(kind, id));
  await pool.execute("UPDATE islamdb_content_index_jobs SET scope=JSON_SET(scope,'$.cachePublished',1) WHERE id=?", [job]);
}
async function updateSearch(scope: EditScope, conn: PoolConnection, gradesOnly: boolean, bodyOnly: boolean) {
  const client = searchClient("write"),
    index = client.index(indexName);
  const snapshots = virtualHadithSnapshot;
  const virtualBooks = new Set();
  if (!bodyOnly && (scope.sharh.length || scope.headingSharh.length)) {
    const catalog = await sharhBooks.sync();
    if (catalog.created) await model.Library.reloadBooks();
  }
  for (const name of [
    "intro",
    "record",
    "virtual",
    "commentary",
    "sharh",
    "headingSharh",
  ] as const) {
    const s = sources[name],
      keys = scope[name];
    for (let i = 0; i < keys.length; i += 100) {
      const batch = keys.slice(i, i + 100),
        slots = batch.map(() => "?").join(",");
      const query = async (sql: string) =>
        (await conn.execute<RowDataPacket[]>(sql, batch))[0];
      const data = await query(
        `SELECT ${s.id} sourceId,${s.fields} FROM ${s.from} WHERE ${s.id} IN (${slots}) AND (${s.where})`,
      );
      await attachIndexGrades(data, async (sql, params = []) => (await conn.execute<RowDataPacket[]>(sql, params))[0]);
      const present = new Set(data.map((r) => String(r.sourceId)));
      const removed = batch.filter((id) => !present.has(id));
      const tasks = [];
      if (data.length)
        tasks.push(
          await index.addDocuments(
            data.map((r) => toDocument(name, r)),
            { primaryKey: "id" },
          ),
        );
      if (removed.length)
        tasks.push(
          await index.deleteDocuments(removed.map((id) => name + "_" + id)),
        );
      for (const task of tasks) {
        const done = await client.tasks.waitForTask(task, { timeout: 120000 });
        if (done.status !== "succeeded")
          throw Error("Content search update failed");
      }
      if (name === "virtual" && !gradesOnly) {
        for (const r of await query(
          `SELECT DISTINCT bookId FROM hadiths_virtual WHERE id IN (${slots})`,
        ))
          virtualBooks.add(r.bookId);
      }
    }
  }
  // A virtual book can lose its final member. Refresh its empty snapshot too.
  for (const id of scope.books) {
    const [books] = await conn.execute<RowDataPacket[]>(
      "SELECT id FROM books WHERE id=? AND virtual=1",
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
    const [locked] = await conn.execute<RowDataPacket[]>(
      "SELECT GET_LOCK(?,0) ok",
      [key],
    );
    if (Number(locked[0].ok) !== 1) return false;
    const [available] = await conn.execute<RowDataPacket[]>(
      "SELECT GET_LOCK(?,0) ok",
      [id],
    );
    if (Number(available[0].ok) !== 1) return false;
    const [jobs] = await conn.execute<RowDataPacket[]>(
      "SELECT scope FROM islamdb_content_index_jobs WHERE id=?",
      [id],
    );
    if (jobs.length) {
      const payload = JSON.parse(jobs[0].scope);
      const bodyOnly = payload.selector?.bodyOnly === true;
      if (bodyOnly && !payload.cachePublished) {
        await invalidateReaderCache(bodyTag(payload.selector.kind, payload.selector.id));
        await conn.execute("UPDATE islamdb_content_index_jobs SET scope=JSON_SET(scope,'$.cachePublished',1) WHERE id=?", [id]);
      }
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
      if (!bodyOnly) await invalidateReaderCache();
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
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const pending = await rows(
        "SELECT id FROM islamdb_content_index_jobs ORDER BY created LIMIT 1",
      );
      if (pending[0]) {
        const { initialize } = await import("../study/studyGateway.js");
        await initialize();
        await runEditIndex(pending[0].id);
      }
    } catch (e) {
      if ((e as { code?: string }).code !== "ER_NO_SUCH_TABLE")
        logFailure("Content reindex worker unavailable", e);
    } finally {
      busy = false;
    }
  }, 60000);
  timer.unref();
  return () => clearInterval(timer);
}

// The legacy command owns its SQL transaction. Publish its recovery scope first,
// holding a connection-scoped lock so the worker only reads the committed result.
export async function withIndexIntent<T>(
  selector: { kind: string; id: string; bodyOnly?: boolean; relatedReports?: string[] },
  before: EditScope,
  mutate: (jobId: string) => Promise<T>,
) {
  await prepareEditIndex();
  const conn = await pool.getConnection(),
    id = randomUUID();
  try {
    await conn.execute("SELECT GET_LOCK(?,0)", [id]);
    await conn.execute(
      "INSERT INTO islamdb_content_index_jobs(id,scope) VALUES(?,?)",
      [id, JSON.stringify({ selector, before })],
    );
    return { id, result: await mutate(id) };
  } finally {
    conn.destroy();
  }
}
