import type {EditQueries} from "../../../editTransaction.js";
import { hasDatabaseCode } from "../../../dbErrors.js";
import crypto from "crypto";

const {randomUUID} = crypto;
const valid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const url = (row: { [key: string]: unknown; guid?: string; handle?: string; id?: number | string }) => valid(row.guid) ? '/community/p/' + row.guid.toLowerCase() : `/community/@${row.handle}/${row.id}`;
async function migrate(q: EditQueries["rows"]) {
  try { await q('ALTER TABLE community_posts ADD COLUMN guid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL'); }
  catch (err) { if (!hasDatabaseCode(err, 'ER_DUP_FIELDNAME')) throw err; }
  try { await q('ALTER TABLE community_posts ADD UNIQUE KEY community_posts_guid (guid)'); }
  catch (err) { if (!hasDatabaseCode(err, 'ER_DUP_KEYNAME')) throw err; }
  // UUIDv4 uses cryptographic randomness, unlike MySQL's time-based UUID().
  // Conditional writes preserve identities if startup workers overlap.
  while (true) {
    const rows = await q('SELECT id FROM community_posts WHERE guid IS NULL ORDER BY id LIMIT 500');
    if (!rows.length) break;
    const cases = rows.map(() => 'WHEN ? THEN ?').join(' ');
    await q(`UPDATE community_posts SET guid=CASE id ${cases} END WHERE guid IS NULL AND id IN (?)`,
      [...rows.flatMap(row => [row.id,randomUUID()]), rows.map(row=>row.id)]);
  }
}
export default {valid,url,create:randomUUID,migrate};
