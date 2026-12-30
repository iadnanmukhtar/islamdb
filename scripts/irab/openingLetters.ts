import assert from "node:assert/strict";
import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../../server/db.js";
import { jadwalAlias } from "../../server/features/quran/irab.js";
import { irabProblem } from "../../server/features/quran/irabIntegrity.js";

// Editorial cross-references. Preserve the archived passage and all subsequent edits.
const openings = [28, 30, 31, 32, 40, 41, 45, 46];
const db = await pool.getConnection();
try {
  await db.beginTransaction();
  const [sources] = await db.execute<RowDataPacket[]>(
    `SELECT s.* FROM quran_irab_sections s JOIN books b ON b.id=s.bookId
     WHERE b.alias=? AND s.surah=2 AND s.ayah=1 AND s.title='الإعراب المفصل' FOR UPDATE`,
    [jadwalAlias],
  );
  assert.equal(sources.length, 1);
  const source = sources[0];
  assert(source.content.startsWith("حروف مقطّعة لا محل لها من الإعراب"));
  const content = "قال محمود صافي في إعراب الحروف المقطّعة في أول سورة البقرة (٢:١):\n\n" + source.content;
  assert(!irabProblem(content, source.notes));
  const [existing] = await db.query<RowDataPacket[]>(
    "SELECT * FROM quran_irab_sections WHERE bookId=? AND ayah=1 AND surah IN (?) FOR UPDATE",
    [source.bookId, openings],
  );
  const additions = openings.flatMap((surah) => {
    const entryId = source.entryId + "_ref_" + surah;
    const saved = existing.filter((row) => row.surah === surah);
    if (saved.length) {
      assert(saved.length === 1 && saved[0].entryId === entryId, "Unexpected section at " + surah + ":1");
      return [];
    }
    return [[source.sourceId, surah, entryId, surah, 1, source.title, content, source.notes, source.bookId]];
  });
  if (additions.length && process.argv.includes("--apply")) {
    await db.query(
      "INSERT INTO quran_irab_sections (sourceId,position,entryId,surah,ayah,title,content,notes,bookId) VALUES ?",
      [additions],
    );
    await db.commit();
    console.log("Inserted", additions.length);
  } else {
    await db.rollback();
    console.log("Missing", additions.length);
  }
} finally {
  db.release();
  await pool.end();
}
