import { indexedReaderPart } from "../../reader/detailIndex.js";
import { attachCanonicalPaths } from "../canonicalHadithLocation.js";
import { rows as query } from "../../../db.js";
import type { RowDataPacket } from "mysql2";
import { cachedReader } from "../../../http/readerCache.js";
import utils from "../../reader/services/Utils.js";
import { sunnahBooks, sunnahDay } from "../../../../shared/sunnah-day.js";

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

function get(options: Options) {
  const day = sunnahDay();
  if (options.another || options.day === String(day) && options.id) return selectReminder(options, day);
  return cachedReader(["sunnah-day", day], () => selectReminder({}, day), "formatted-v1", {
    dailySelection: row => ({day, path: row ? "/" + row.payload.alias + ":" + row.payload.num : ""}),
  });
}

async function selectReminder(options: Options, day: number) {
  const eligible = await indexedReaderPart("sunnah", "eligible", "membership", () => query(`SELECT hId, book_alias FROM v_hadiths_virtual_snapshot
    WHERE book_alias IN (${sunnahBooks.map(() => "?").join(",")}) AND TRIM(body)<>'' AND TRIM(body_en)<>''
    ORDER BY SHA2(CONCAT('sunnah-daily:', hId), 256), hId`, [...sunnahBooks]));
  const selected = choose(eligible, options, day);
  if (!selected) return null;
  const row = await indexedReaderPart("sunnah:" + selected.book_alias, String(selected.hId), "projection", async () => {
    const [row] = await query(`SELECT hId virtualId, hId_ref sourceHadithId, num, body, body_en, book_alias AS alias, book_name AS name, book_name_en AS name_en, book_shortName_en AS bookName FROM v_hadiths_virtual_snapshot
    WHERE book_alias=? AND hId=? LIMIT 1`, [selected.book_alias, selected.hId]);
    if (row) await attachCanonicalPaths([row]);
    return row;
  }, Boolean);
  if (!row) return null;
  return {
    sourceHadithId: row.sourceHadithId, virtualId: selected.hId,
    payload: {
      alias: row.alias, bookName: row.bookName, name: row.name, name_en: row.name_en, num: row.num,
      day, id: String(selected.hId), more: eligible.length > 1, canonicalPath: row.canonicalPath,
      arabic: utils.heroReadingText(row.body), english: utils.heroReadingText(row.body_en),
    },
  };
}

export default { choose, get };
