import { indexedReaderPart } from "../../reader/detailIndex.js";
import { attachCanonicalPaths } from "../canonicalHadithLocation.js";
import { rows as query } from "../../../db.js";
import type { RowDataPacket } from "mysql2";
import runtimeRefresh from "../../reader/services/RuntimeRefresh.js";
import runtime from "../../../runtime.js";

interface Options { day?: unknown; id?: unknown; another?: boolean }
function choose(rows: RowDataPacket[], options: Options, day: number) {
  if (!rows.length) return null;
  const current = options.day === String(day)
    ? rows.findIndex(row => String(row.hId) === options.id) : -1;
  let index = current < 0 ? day % rows.length : current;
  if (options.another && rows.length > 1)
    index = (index + 1 + Math.floor(Math.random() * (rows.length - 1))) % rows.length;
  return rows[index];
}

let daily: {day: number; generation: string; expires: number; result: ReturnType<typeof selectReminder>} | undefined;
function get(options: Options) {
  const day = Math.floor((Date.now() - 5 * 3600000) / 86400000);
  if (options.another || options.day === String(day) && options.id) return selectReminder(options, day);
  const generation = runtimeRefresh.seenGeneration;
  if (!daily || daily.day !== day || daily.generation !== generation || daily.expires <= Date.now()) {
    const result = selectReminder({}, day).catch((error: unknown) => {
      if (daily === entry) daily = undefined;
      throw error;
    });
    const entry = { day, generation, expires: Date.now() + 60000, result };
    daily = entry;
  }
  return daily.result;
}

async function selectReminder(options: Options, day: number) {
  const eligible = await indexedReaderPart("sunnah", "eligible", "membership", () => runtime.query(`SELECT hId, book_alias FROM v_hadiths_virtual_snapshot
    WHERE book_alias IN ('mujtaba', 'adhkar', 'yawm-laylah') AND TRIM(body)<>'' AND TRIM(body_en)<>''
    ORDER BY SHA2(CONCAT('sunnah-daily:', hId), 256), hId`));
  const selected = choose(eligible, options, day);
  if (!selected) return null;
  const row = await indexedReaderPart("sunnah:" + selected.book_alias, String(selected.hId), "projection", async () => {
    const [row] = await query(`SELECT hId virtualId, num, body, body_en, book_alias AS alias, book_name AS name, book_name_en AS name_en, book_shortName_en AS bookName FROM v_hadiths_virtual_snapshot
    WHERE book_alias=? AND hId=? LIMIT 1`, [selected.book_alias, selected.hId]);
    if (row) await attachCanonicalPaths([row]);
    return row;
  }, Boolean);
  return row && { canonicalPath: row.canonicalPath, alias: row.alias, bookName: row.bookName, name: row.name, name_en: row.name_en, num: row.num, body: row.body, body_en: row.body_en, id: String(selected.hId), day, more: eligible.length > 1 };
}

export default { choose, get };
