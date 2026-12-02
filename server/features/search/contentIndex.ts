import { createHash, randomUUID } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool, rows } from "../../db.js";
import { shared } from "../../shared.js";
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
  selector?: { kind: string; id: string; structural: boolean; relatedReports?: string[] },
) {
  const id = randomUUID();
  await conn.execute(
    "INSERT INTO islamdb_content_index_jobs(id,scope) VALUES(?,?)",
    [id, JSON.stringify(selector ? { before: scope, selector } : scope)],
  );
  return id;
}
async function updateSearch(scope: EditScope, conn: PoolConnection) {
  const client = searchClient("write"),
    index = client.index(indexName),
    elastic = shared("./lib/Index");
  const snapshots = shared("./lib/VirtualHadithSnapshot"),
    navigation = shared("./lib/SharhNavigationIndex");
  const virtualBooks = new Set(),
    headingBooks = new Set();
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
      if (name === "intro") {
        const h = await query(`SELECT * FROM v_toc WHERE tId IN (${slots})`);
        if (h.length) await elastic.updateBulk("toc", h);
        for (const r of h) headingBooks.add(r.book_id);
        const live = new Set(h.map((r) => String(r.tId)));
        for (const id of batch.filter((id) => !live.has(id)))
          await elastic.delete("toc", id);
      } else if (name === "record") {
        const h = await shared("./lib/HadithTranslationIndexView").byIds(batch);
        if (h.length) await elastic.updateBulkPartial("hadiths", h);
        const live = new Set(h.map((r: Record<string, any>) => String(r.hId)));
        for (const id of batch.filter((id) => !live.has(id)))
          await elastic.delete("hadiths", id);
        if (h.length) await shared("./lib/HadithSharhIndex").syncHadiths(h);
      } else if (name === "virtual") {
        for (const r of await query(
          `SELECT DISTINCT bookId FROM hadiths_virtual WHERE id IN (${slots})`,
        ))
          virtualBooks.add(r.bookId);
      } else if (name === "commentary") {
        const h =
          await query(`SELECT c.*,c.id hId,'commentary' doctype,0 book_id,'quran' book_alias,
          b.ordinal,b.alias commentary_alias,b.type commentary_type,b.shortName commentary_shortName,b.shortName_en commentary_shortName_en,
          b.name_en commentary_name_en,b.title commentary_name,b.author commentary_author,b.author_en commentary_author_en,
          b.death commentary_author_death,b.lang,b.source,b.format,q.h1,q.h2,q.h2_id,q.h2_title,q.h2_title_en,q.path section_path,
          CONCAT('quran:',c.surah,':',c.ayahFrom,IF(c.ayahTo>c.ayahFrom,CONCAT('-',c.ayahTo),'')) ref
          FROM hadiths_commentary c JOIN books b ON b.id=c.bookId JOIN hadiths h ON h.id=c.hadithId JOIN v_toc q ON q.tId=h.tocId
          WHERE c.id IN (${slots}) AND b.hidden=0 AND b.source='local'`);
        for (const r of h) {
          r.path = r.ref;
          for (const field of ["text", "text_en", "footnotes", "footnotes_en"])
            if (r[field])
              r[field] = shared("./lib/Tafsir").stripPageMarkers(r[field]);
        }
        if (h.length) await elastic.updateBulkPartial("commentaries", h);
        const live = new Set(h.map((r) => String(r.hId)));
        for (const id of batch.filter((id) => !live.has(id)))
          await elastic.delete("commentaries", id);
      } else if (name === "sharh") {
        const sh = shared("./lib/HadithSharhIndex");
        const docs = await sh.documents(
          "hs.id IN (" + batch.map(Number).join(",") + ")",
          batch.length,
        );
        if (docs.length) await sh.writeBatch(docs);
        const live = new Set(
          docs.map((r: Record<string, any>) => String(r.id)),
        );
        for (const id of batch.filter((id) => !live.has(id)))
          await elastic.delete("sharhs", id);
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
  for (const id of virtualBooks) await snapshots.refreshBook(id);
  if (headingBooks.size) await navigation.syncSourceBooks([...headingBooks]);
  if (scope.books.length) await navigation.refreshBooks(scope.books);
  for (const [type, affected] of [
    ["toc", scope.intro],
    ["hadiths", scope.record],
    ["commentaries", scope.commentary],
    ["sharhs", scope.sharh],
  ] as const)
    if (affected.length) await elastic.refresh(type);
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
      const scope = payload.selector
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
      await updateSearch(scope, conn);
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
    console.error(
      "Content reindex pending",
      id,
      e instanceof Error ? e.message : "Index unavailable",
    );
    return false;
  } finally {
    conn.destroy();
  }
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
        console.error("Content reindex worker unavailable");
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
  selector: { kind: string; id: string },
  before: EditScope,
  mutate: () => Promise<T>,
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
    return { id, result: await mutate() };
  } finally {
    conn.destroy();
  }
}
