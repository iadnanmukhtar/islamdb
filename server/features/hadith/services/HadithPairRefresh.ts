import Pairs from "./HadithBilingualPairs.js";
import HdithMetadata from "./HdithMetadata.js";
import Books from "../../library/services/Books.js";
import Utils from "../../reader/services/Utils.js";
import Hadith from "./Hadith.js";
import RuntimeRefresh from "../../reader/services/RuntimeRefresh.js";
import { pool } from "../../../db.js";
import type { RowDataPacket } from "mysql2";

interface PairChange {
  type?: string;
  affected_hadith_ids?: (number | string)[];
  affected_book_aliases?: string[];
}

async function refresh(pair: PairChange) {
  const ids = pair.affected_hadith_ids || [];
  const aliases = new Set(pair.affected_book_aliases || []);
  const virtualBooks = new Set<number>();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100);
    const [rows] = await pool.query<(RowDataPacket & {id: number; alias: string})[]>("SELECT DISTINCT b.id,b.alias FROM hadiths_virtual v JOIN books b ON b.id=v.bookId WHERE v.hadithId IN (?)", [batch]);
    rows.forEach(row => { virtualBooks.add(Number(row.id)); aliases.add(row.alias); });
  }
  for (const id of virtualBooks) await pool.execute("CALL refresh_v_hadiths_virtual_snapshot(?)", [id]);
  for (const alias of aliases) {
    await Books.touchBookContentLastmodByAlias(alias);
    await Utils.flushCacheContaining(alias);
    await Utils.flushCacheContaining(`book:${alias}`);
    await Utils.flushBookDiskCache(alias, { strict: true });
  }
  HdithMetadata.invalidatePrimaryNarratorSuggestionCache();
  HdithMetadata.invalidateSharhTitleSuggestionCache();
  if (pair.type === 'narrator') await Pairs.rebuildNarratorCatalog();
  // Reload grade/attribution options in this worker and notify the other workers.
  await Hadith.a_reinit();
  await RuntimeRefresh.publish();
  // v_hadiths includes physical and virtual occurrences; the regular index
  // attachment pipeline includes narrator, grade, and explanation metadata.
}
export default { refresh };
