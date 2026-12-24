import type { RowDataPacket } from "mysql2";
import { readingNames } from "../shared/reading-names.js";
import { readingSeed } from "./reading-seed.js";
import { pool } from "../server/db.js";

const conn = await pool.getConnection();
const query = async (sql: string, values: unknown[] = []) => (await conn.query<RowDataPacket[]>(sql, values))[0];
try {
  await conn.query(`CREATE TABLE IF NOT EXISTS quran_reading_names (
    name_key VARCHAR(64) CHARACTER SET ascii PRIMARY KEY,
    arabic VARCHAR(160) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const columns = await query("SHOW COLUMNS FROM quran_reading_names");
  const additions = ["name_en VARCHAR(160)", "parent_key VARCHAR(64) CHARACTER SET ascii",
    "narrator_key VARCHAR(64) CHARACTER SET ascii", "ordinal SMALLINT UNSIGNED"]
    .filter(def => !columns.some(c => c.Field === def.split(" ")[0]));
  if (additions.length) await conn.query("ALTER TABLE quran_reading_names " + additions.map(def => "ADD " + def).join(", "));

  await conn.beginTransaction();
  const original = new Map((await query("SELECT name_key,arabic FROM quran_reading_names FOR UPDATE"))
    .map(row => [row.name_key, row.arabic as string]));
  const { names, books } = readingSeed();
  await conn.query(`INSERT INTO quran_reading_names (name_key,arabic,name_en,parent_key,narrator_key,ordinal) VALUES ?
    ON DUPLICATE KEY UPDATE name_en=COALESCE(name_en,VALUES(name_en)),parent_key=VALUES(parent_key),
    narrator_key=VALUES(narrator_key),ordinal=VALUES(ordinal)`, [[...names.values()]]);
  let [{ id }] = await query("SELECT id FROM books ORDER BY id DESC LIMIT 1 FOR UPDATE");
  const moved: string[] = [];
  for (const [alias, english, reading] of books) {
    const arabic = reading ? original.get(alias) ?? readingNames[alias] : "مُعْجَمُ كَلِمَاتِ الْقُرْآنِ الْكَرِيمِ";
    const type = reading ? "mushaf" : "dictionary";
    const [existing] = await query("SELECT id,type,name FROM books WHERE alias=? FOR UPDATE", [alias]);
    if (existing && (existing.type !== type || (original.has(alias) && existing.name !== arabic)))
      throw Error("Conflicting catalog record " + alias);
    if (!existing) {
      // Dedicated catalogs publish these virtual works. Exclude them from ordinary passage lists.
      await conn.query(`INSERT INTO books (id,alias,type,hidden,\`virtual\`,lang,name,name_en,shortName,shortName_en,properties)
        VALUES (?,?,?,1,1,'ar',?,?,?,?,?)`, [++id, alias, type, arabic, english, "", "",
          JSON.stringify(reading ? { reading } : {})]);
    }
    if (original.has(alias)) moved.push(alias);
  }
  // Transfer the legacy labels only if the destination preserves every byte.
  if (original.has("narrator-duri-kisai")) {
    if (original.get("narrator-duri-kisai") !== original.get("narrator-duri-abu-amr")) throw Error("Conflicting Dūrī labels");
    moved.push("narrator-duri-kisai");
  }
  if (moved.length) {
    const [{ n }] = await query(`SELECT COUNT(*) n FROM books b JOIN quran_reading_names r
      ON BINARY b.alias=BINARY r.name_key WHERE r.name_key IN (?) AND BINARY b.name=BINARY r.arabic`, [moved]);
    if (Number(n) !== moved.filter(key => key.startsWith("mushaf-")).length) throw Error("Title transfer mismatch");
    await conn.query("DELETE FROM quran_reading_names WHERE name_key IN (?)", [moved]);
  }

  // Older readers omit verse mappings for stored Manzils. Activate the same rows after their upgrade.
  const divisions = await query("SELECT h1 FROM toc WHERE bookId=0 AND quran_subdivision IN ('manzil','manzil-staged') FOR UPDATE");
  const surahs = await query("SELECT h1,title,surah_ayahs FROM toc WHERE bookId=0 AND level=1 ORDER BY h1");
  const starts = [1,5,10,17,26,37,50,115];
  if (surahs.length !== 114 || surahs.reduce((sum,s) => sum + Number(s.surah_ayahs),0) !== 6236) throw Error("Incomplete surah catalog");
  for (let n = 1; n <= 7; n++) {
    if (divisions.some(d => Number(d.h1) === n)) continue;
    const group = surahs.slice(starts[n-1]-1, starts[n]-1);
    const mapping = Object.fromEntries(group.map(s => [Number(s.h1), "1-" + s.surah_ayahs]));
    const count = group.reduce((sum,s) => sum + Number(s.surah_ayahs),0);
    await conn.query(`INSERT INTO toc (bookId,level,h1,title,title_en,start,end,count,quran_subdivision,quran_verse_mapping)
      VALUES (0,0,?,?,?,?,?,?,'manzil-staged',?)`, [n, group[0].title, "Manzil " + n,
      starts[n-1] + ":1", (starts[n]-1) + ":" + group.at(-1)!.surah_ayahs, count, JSON.stringify(mapping)]);
  }
  if (process.argv.includes("--activate-manzils"))
    await conn.query("UPDATE toc SET quran_subdivision='manzil' WHERE bookId=0 AND quran_subdivision='manzil-staged'");
  const [check] = await query(`SELECT COUNT(*) n, SUM(count) total FROM toc WHERE bookId=0 AND quran_subdivision IN ('manzil','manzil-staged')`);
  if (Number(check.n) !== 7 || Number(check.total) !== 6236) throw Error("Invalid Manzils");
  if (process.argv.includes("--apply")) await conn.commit();
  else await conn.rollback();
  console.log({ applied: process.argv.includes("--apply"), names: names.size, books: books.length, moved: moved.length, manzils: check });
} catch (error) {
  await conn.rollback();
  throw error;
} finally {
  conn.release();
  await pool.end();
}
