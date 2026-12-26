// Run from the IslamDB root with node --import tsx. No model calls or writes.
import { pool } from "../../../server/db.ts";
import runtime from "../../../server/runtime.ts";
import records from "../../../server/features/hadith/services/translationRecords.ts";
import { buildRevisionMessages } from "../../../server/features/hadith/services/HadithRevision.ts";

const args = process.argv.slice(2);
const ids = [...new Set(args.map(Number))];
if (!ids.length || ids.some(id => !Number.isSafeInteger(id) || id < 1))
  throw Error("Supply positive source hadith IDs");

runtime.connect(pool);
try {
  const items = await records.byIds(ids);
  const byId = new Map(items.map(item => [Number(item.hId), item]));
  const missing = ids.filter(id => !byId.has(id));
  if (missing.length) throw Error("Missing reports: " + missing.join(", "));
  let instructions;
  const reports = ids.map(id => {
    const item = byId.get(id);
    const [system, user] = buildRevisionMessages(item, undefined, { source: "admin_revise" });
    instructions ??= system.content;
    if (instructions !== system.content) throw Error("Request one report at a time");
    const { chain_en, body_en, footnote_en } = item;
    return { id, ref: item.ref, input: user.content, existing: { chain_en, body_en, footnote_en } };
  });
  console.log(JSON.stringify({ instructions, reports }, null, 2));
} finally {
  await pool.end();
}
