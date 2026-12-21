import {hasDatabaseCode} from "../../dbErrors.js";
import { pool, rows } from "../../db.js";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";

export function interactionType(value: unknown) {
  return value === "toc" || value === "content" ? value : "hadith";
}

export function positiveId(value: unknown) {
  const id = /^\d+$/.test(String(value)) ? Number(value) : NaN;
  return Number.isSafeInteger(id) && id > 0 ? id : NaN;
}

// A passage can be merged after the initial target check. Serialize the
// insert with the organizer's FOR UPDATE lock and attachment check.
export async function insertHeadingInteraction(id: number | string, sql: string) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[heading]] = await conn.execute<RowDataPacket[]>("SELECT id FROM toc WHERE id=? FOR SHARE", [id]);
    const result = heading ? (await conn.query<ResultSetHeader>(sql))[0] : undefined;
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

type InteractionTable = "hadiths_comments" | "hadiths_likes";
const pending = new Map<InteractionTable, Promise<void>>();

export function ensureInteractionType(table: InteractionTable) {
  const existing = pending.get(table);
  if (existing) return existing;
  const ready = (async () => {
    const columns = await rows("SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME='type' LIMIT 1", [table]);
    if (!columns.length) {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN type varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'hadith' AFTER hadithId`).catch(error => { if (!hasDatabaseCode(error, "ER_DUP_FIELDNAME")) throw error; });
    }
    const byUser = table === "hadiths_likes";
    const index = `ndx_${table}_type_target${byUser ? "_user" : ""}`;
    const indexes = await rows("SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=? LIMIT 1", [table, index]);
    if (!indexes.length) await pool.query(`CREATE INDEX ${index} ON ${table} (type, hadithId${byUser ? ", user_uid" : ""})`).catch(error => { if (!hasDatabaseCode(error, "ER_DUP_KEYNAME")) throw error; });
  })().catch(error => {
    pending.delete(table);
    throw error;
  });
  pending.set(table, ready);
  return ready;
}
