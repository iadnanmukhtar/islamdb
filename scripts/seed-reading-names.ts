import { readingNames } from "../shared/reading-names.js";
import { pool } from "../server/db.js";

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS quran_reading_names (
    name_key VARCHAR(64) CHARACTER SET ascii PRIMARY KEY,
    arabic VARCHAR(160) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const entries = Object.entries(readingNames);
  await pool.query(`INSERT INTO quran_reading_names (name_key, arabic) VALUES ?
    ON DUPLICATE KEY UPDATE name_key=name_key`, [entries]);
  const [rows] = await pool.query<import("mysql2").RowDataPacket[]>(
    "SELECT name_key, arabic FROM quran_reading_names");
  const saved = new Map(rows.map(r => [r.name_key, r.arabic]));
  for (const [key, name] of entries) {
    if (!/[ً-ْ]/u.test(saved.get(key) || "")) throw new Error("Missing vocalized name for " + key);
    if (saved.get(key) !== name) console.log("Preserved custom name for", key);
  }
  console.log("Verified", entries.length, "reading names");
} finally {
  await pool.end();
}
