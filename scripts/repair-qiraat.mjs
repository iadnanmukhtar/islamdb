// node --import tsx scripts/repair-qiraat.mjs [--apply]
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { writeFile } from "node:fs/promises";
import { pool } from "../server/db.ts";
import { correctRules, storeRules } from "./qiraat-corrections.mjs";

const db = await pool.getConnection();
try {
  const [rows] = await db.query("SELECT surah,ayah,readings FROM quran_qiraat_rules");
  assert.equal(rows.length, 6236);
  const ref = r => r.surah + ":" + r.ayah;
  const verses = structuredClone(Object.fromEntries(rows.map(r => [ref(r), r.readings])));
  const stats = await correctRules(db, verses);
  const changed = rows.filter(r => !isDeepStrictEqual(r.readings, verses[ref(r)]));
  for (const items of Object.values(verses)) {
    assert(items.every((item,i) => item.word && item.sections.length && item.position > (items[i-1]?.position ?? 0)));
  }
  console.log(stats, { changed: changed.length });
  if (changed.length && process.argv.includes("--apply")) {
    const backup = "/private/tmp/qiraat-before-" + Date.now() + ".json";
    await writeFile(backup, JSON.stringify(changed), { flag: "wx", mode: 0o600 });
    console.log({backup});
    await db.beginTransaction();
    const keys = changed.map(r => [r.surah,r.ayah]);
    const select = "SELECT surah,ayah,readings FROM quran_qiraat_rules WHERE (surah,ayah) IN (?) ORDER BY surah,ayah";
    const [before] = await db.query(select + " FOR UPDATE", [keys]);
    assert.deepEqual(before, changed.sort((a,b) => a.surah-b.surah || a.ayah-b.ayah));
    const [edits] = await db.query("SELECT ref FROM quran_qiraat_edits WHERE word_position>0 AND ref IN (?) FOR UPDATE", [changed.map(ref)]);
    assert.equal(edits.length, 0);
    await storeRules(db, changed.map(r => [r.surah, r.ayah, JSON.stringify(verses[ref(r)])]));
    const [after] = await db.query(select, [keys]);
    assert.equal(after.length, changed.length);
    for (const row of after) assert.deepEqual(row.readings, verses[ref(row)]);
    await db.commit();
    console.log("Verified and committed", after.length);
  }
} finally {
  await db.rollback();
  db.release();
  await pool.end();
}
