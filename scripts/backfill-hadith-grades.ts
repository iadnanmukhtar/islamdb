// Upgrade existing search documents in place. Missing documents belong to the normal
// indexer. Never create a grade-only document or overwrite its searchable text.
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../server/db.js";
import { attachIndexGrades } from "../server/features/hadith/gradeIndex.js";
import {
  indexName,
  searchClient,
} from "../server/features/search/searchService.js";
import { sources } from "../server/features/search/sources.js";

const client = searchClient("write");
const index = client.index(indexName);
const lock = createHash("sha256")
  .update("islamdb/search/" + indexName)
  .digest("hex");
const conn = await pool.getConnection();
try {
  for (const name of ["record", "virtual"]) {
    const source = sources[name];
    let cursor = "0",
      updated = 0;
    for (;;) {
      const [locked] = await conn.query<RowDataPacket[]>(
        "SELECT GET_LOCK(?,10) ok",
        [lock],
      );
      if (!Number(locked[0].ok)) {
        await delay(1000);
        continue;
      }
      try {
        const [batch] = await conn.execute<RowDataPacket[]>(
          `SELECT ${source.id} sourceId,h.id reportId,'hadith' corpus FROM ${source.from}
           WHERE ${source.id}>? AND (${source.where}) ${name === "record" ? "AND b.type='hadith'" : ""}
           ORDER BY ${source.id} LIMIT 3000`,
          [cursor],
        );
        if (!batch.length) break;
        cursor = String(batch.at(-1)!.sourceId);
        const docId = (row: RowDataPacket) => name + "_" + row.sourceId;
        const { results } = await index.getDocuments({
          filter: [],
          ids: batch.map(docId),
          fields: ["id", "primaryGrade"],
          limit: batch.length,
        });
        const missing = new Set(
          results
            .filter((doc) => !Object.hasOwn(doc, "primaryGrade"))
            .map((doc) => doc.id),
        );
        const pending = batch.filter((row) => missing.has(docId(row)));
        if (pending.length) {
          await attachIndexGrades(
            pending,
            async (sql, params = []) =>
              (await conn.execute<RowDataPacket[]>(sql, params))[0],
          );
          const task = await index.updateDocuments(
            pending.map((row) => ({
              id: docId(row),
              reportGrades: row.reportGrades,
              primaryGrade: row.primaryGrade,
            })),
          );
          const done = await client.tasks.waitForTask(task, {
            timeout: 600000,
            interval: 250,
          });
          if (done.status !== "succeeded")
            throw Error(done.error?.message || done.status);
          updated += pending.length;
        }
        console.log(name, cursor, updated);
      } finally {
        await conn.query("SELECT RELEASE_LOCK(?)", [lock]);
      }
    }
  }
} finally {
  conn.release();
  await pool.end();
}
