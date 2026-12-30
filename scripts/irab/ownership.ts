import assert from "node:assert/strict";
import { pool, rows } from "../../server/db.js";
import { irabAliases } from "../../server/features/quran/irab.js";

// Run after migrate.ts. Only this upgrade resolves the old commentary IDs.
try {
  const columns = await rows("SHOW COLUMNS FROM quran_irab_sections");
  if (!columns.some((c) => c.Field === "bookId")) {
    const [matched] = await rows(
      `SELECT COUNT(*) n, COUNT(b.id) owned FROM quran_irab_sections s
      LEFT JOIN hadiths_commentary c ON c.id=s.sourceId
      LEFT JOIN books b ON b.id=c.bookId AND b.alias IN (?,?)`,
      [...irabAliases],
    );
    assert.equal(matched.n, matched.owned);
    await pool.query(`ALTER TABLE quran_irab_sections ADD id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE,
      ADD bookId INT UNSIGNED NULL, ADD INDEX book_sections(bookId,id),
      ADD CONSTRAINT irab_nonempty CHECK (CHAR_LENGTH(TRIM(content))>0 AND CHAR_LENGTH(TRIM(title))>0),
      ADD CONSTRAINT irab_range CHECK (surah BETWEEN 1 AND 114 AND ayah BETWEEN 1 AND 286)`);
  }
  if (!columns.some((c) => c.Field === "bookId" && c.Null === "NO")) {
    await pool.query(`UPDATE quran_irab_sections s JOIN hadiths_commentary c ON c.id=s.sourceId
      SET s.bookId=c.bookId,s.updatedAt=s.updatedAt WHERE s.bookId IS NULL`);
    await pool.query("ALTER TABLE quran_irab_sections MODIFY bookId INT UNSIGNED NOT NULL");
  }
  console.log(
    await rows(
      "SELECT b.alias,count(*) n FROM quran_irab_sections s JOIN books b ON b.id=s.bookId GROUP BY b.alias",
    ),
  );
} finally {
  await pool.end();
}
