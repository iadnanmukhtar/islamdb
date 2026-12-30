import assert from "node:assert/strict";
import { pool, rows } from "../../server/db.js";
import { irabAliases } from "../../server/features/quran/irab.js";
import { irabSections, irabVerses, type IrabPassage } from "./sections.js";

// One-time import. Never replace editorial changes on a subsequent run.
try {
  const passages = (await rows(
    `SELECT b.alias,c.id,c.surah,c.ayahFrom,c.ayahTo,c.text
    FROM hadiths_commentary c JOIN books b ON b.id=c.bookId
    WHERE b.alias IN (?,?) ORDER BY c.id`,
    [...irabAliases],
  )) as IrabPassage[];
  assert.equal(passages.length, 6890);
  const verses = await irabVerses(passages);
  let definitions = 0;
  const records = passages.flatMap((row) => {
    const parts = irabSections(row, verses);
    for (const [marker] of row.text.matchAll(/^\[\^[^\]]+\]:/gm)) {
      assert(
        parts.some((p) => p.notes.includes(marker)),
        String(row.id),
      );
      definitions++;
    }
    return parts.map(({ entryId, ayah, title, content, notes }, position) => {
      for (const [marker] of content.matchAll(/\[\^[^\]]+\]/g)) assert(notes.includes(marker + ":"), entryId);
      return [String(row.id), position, entryId, row.surah, ayah, title, content, notes];
    });
  });
  assert.equal(definitions, 7307);
  assert.equal(records.length, 18145);
  assert.equal(new Set(records.map((r) => r.slice(2, 5).join(":"))).size, records.length);
  console.log({ sections: records.length, definitions });
  if (process.argv.includes("--apply")) {
    await pool.query(`CREATE TABLE IF NOT EXISTS quran_irab_sections (
      sourceId BIGINT UNSIGNED NOT NULL,
      position SMALLINT UNSIGNED NOT NULL,
      entryId VARCHAR(64) CHARACTER SET ascii NOT NULL,
      surah TINYINT UNSIGNED NOT NULL,
      ayah SMALLINT UNSIGNED NOT NULL,
      title VARCHAR(128) NOT NULL,
      content MEDIUMTEXT NOT NULL,
      notes MEDIUMTEXT NOT NULL,
      updatedAt TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
      PRIMARY KEY(sourceId,position),
      UNIQUE KEY ayah_entry(surah,ayah,entryId)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    const db = await pool.getConnection();
    try {
      await db.beginTransaction();
      const [existing] = await db.query("SELECT 1 FROM quran_irab_sections LIMIT 1");
      assert.deepEqual(existing, [], "Refusing to overwrite existing sections");
      for (let i = 0; i < records.length; i += 400) {
        await db.query(
          "INSERT INTO quran_irab_sections (sourceId,position,entryId,surah,ayah,title,content,notes) VALUES ?",
          [records.slice(i, i + 400)],
        );
      }
      const [saved] = await db.query({
        sql: "SELECT sourceId,position,entryId,surah,ayah,title,content,notes FROM quran_irab_sections ORDER BY sourceId,position",
        rowsAsArray: true,
      });
      assert.deepEqual(saved, records);
      await db.commit();
      console.log("Verified and committed all sections");
    } catch (e) {
      await db.rollback();
      throw e;
    } finally {
      db.release();
    }
  }
} finally {
  await pool.end();
}
