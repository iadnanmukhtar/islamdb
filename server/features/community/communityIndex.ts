import { pool, rows } from "../../db.js";
import { indexName, searchClient, toDocument } from "../search/searchService.js";
import { authoredPost, sources } from "../search/sources.js";
import { createHash } from "node:crypto";
import { type PoolConnection, type RowDataPacket } from "mysql2/promise";

export function publicationLockKey(target: string) {
  return createHash("sha256")
    .update("islamdb/publications/" + target)
    .digest("hex");
}
export async function acquirePublicationLock(
  conn: PoolConnection,
  target: string,
) {
  const [lock] = await conn.execute<RowDataPacket[]>(
    "SELECT GET_LOCK(?,60) ok",
    [publicationLockKey(target)],
  );
  if (Number(lock[0].ok) !== 1)
    throw new Error("Timed out synchronizing published articles");
}

// Serialize the public snapshot and submission against edits to this post.
export async function syncPost(id: number | string) {
  const conn = await pool.getConnection();
  try {
    await syncPostOnConnection(conn, id);
  } finally {
    conn.destroy();
  }
}

// The caller owns this connection and destroys it to release its advisory locks.
export async function syncPostOnConnection(conn: PoolConnection, id: number | string) {
  const meili = searchClient("write");
  try {
    await acquirePublicationLock(conn, indexName);
    await conn.beginTransaction();
    await conn.execute("SELECT id FROM community_posts WHERE id=? FOR UPDATE", [
      id,
    ]);
    const s = sources.article;
    const [data] = await conn.execute<RowDataPacket[]>(
      `SELECT p.id sourceId,${s.fields} FROM ${s.from} WHERE p.id=? AND ${s.where}`,
      [id],
    );
    const idx = meili.index(indexName);
    const task = data[0]
      ? await idx.addDocuments([toDocument("article", data[0])], {
          primaryKey: "id",
        })
      : await idx.deleteDocument("article_" + id);
    await conn.commit();
    const result = await meili.tasks.waitForTask(task, { timeout: 120000 });
    if (result.status !== "succeeded")
      throw new Error("Article search update failed");
  } catch (err) {
    await conn.rollback();
    throw err;
  }
}
export async function syncAuthor(uid: string) {
  let cursor = "0";
  for (;;) {
    const batch = await rows(
      `SELECT p.id FROM community_posts p WHERE p.author_uid=? AND ${authoredPost} AND p.id>? ORDER BY p.id LIMIT 100`,
      [uid, cursor],
    );
    if (!batch.length) return;
    for (const row of batch) await syncPost(row.id);
    cursor = String(batch.at(-1)!.id);
  }
}
