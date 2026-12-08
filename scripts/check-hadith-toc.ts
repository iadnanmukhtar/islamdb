import { invalidateReaderCache } from "../server/http/readerCache.js";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import type { RowDataPacket } from "mysql2";
import { parseArgs } from "node:util";
import { pool } from "../server/db.js";
import { editionNote } from "../server/features/search/sources.js";
import data from "../shared/hadith-toc/canonical.json" with { type: "json" };

// The optional output is a bilingual crosswalk for editorial review.
const { values, positionals } = parseArgs({ options: { apply: { type: "boolean" } }, allowPositionals: true });
if (positionals.length > 1) throw Error("Expected at most one CSV filename");
const [output] = positionals;
const table: unknown[][] = [["source", "toc_id", "source_level", "source_h1", "source_h2", "source_h3",
  "title_ar", "title_en", "topic_id", "canonical_h1_ar", "canonical_h2_ar", "canonical_h3_ar",
  "canonical_h1", "canonical_h2", "canonical_h3", "edition_note", "source_before", "source_after"]];
const paths = new Map<string, typeof data.topics>();
const names = new Set<string>();
for (const topic of data.topics) {
  const { id, parent, title, title_en } = topic;
  if (!/\p{Script=Arabic}/u.test(title) || !title_en.trim()) throw Error("Missing bilingual label at " + id);
  if (!/[\u064b-\u0652]/u.test(title)) throw Error("Missing tashkīl at " + id);
  const prefix = parent ? paths.get(parent) : [];
  if (!prefix || prefix.length > 2 || paths.has(id)) throw Error("Invalid hierarchy at " + id);
  const path = [...prefix, topic];
  const key = JSON.stringify(path.map(t => t.title));
  if (names.has(key)) throw Error("Duplicate canonical path " + key);
  names.add(key);
  paths.set(id, path);
}

const conn = await pool.getConnection();
try {
  if (values.apply) {
    const ddl = await readFile(new URL("../server/sql/canonical-hadith-toc.sql", import.meta.url), "utf8");
    for (const statement of ddl.split(";").map(s => s.trim()).filter(Boolean)) await conn.query(statement);
  }
  await conn.beginTransaction();
  if (values.apply) {
    await conn.query(`INSERT INTO hadith_canonical_topics (id,parent_id,ordinal,title,title_en) VALUES ?
      ON DUPLICATE KEY UPDATE parent_id=VALUES(parent_id),ordinal=VALUES(ordinal),
      title=VALUES(title),title_en=VALUES(title_en)`,
      [data.topics.map((t, i) => [t.id, t.parent, i + 1, t.title, t.title_en])]);
  }
  for (const [alias, groups] of Object.entries(data.sources)) {
    const index = new Map<number, string>();
    for (const [topic, ids] of Object.entries(groups)) {
      if (!paths.has(topic)) throw Error("Unknown topic " + topic);
      for (const id of ids) {
        if (index.has(id)) throw Error("Duplicate assignment for " + alias + "/" + id);
        index.set(id, topic);
      }
    }
    const [headings] = await conn.execute<RowDataPacket[]>(
      `SELECT t.id,t.level,t.h1,t.h2,t.h3,t.title,t.title_en,${editionNote} editionNote FROM toc t
       JOIN books b ON b.id=t.bookId WHERE b.alias=? ORDER BY t.ordinal,t.id${values.apply ? " FOR SHARE" : ""}`, [alias]);
    for (const h of headings) {
      const topic = index.get(Number(h.id));
      if (!topic) throw Error("Unmapped heading " + alias + "/" + h.id);
      if (output) {
        const [h1, h2, h3] = paths.get(topic)!;
        table.push([alias, h.id, h.level, h.h1, h.h2, h.h3, h.title, h.title_en, topic,
          h1.title, h2?.title, h3?.title, h1.title_en, h2?.title_en, h3?.title_en,
          h.editionNote?.note, h.editionNote?.before, h.editionNote?.after]);
      }
    }
    if (index.size !== headings.length) throw Error("Obsolete heading mapping in " + alias);
    const fields = headings.sort((a, b) => a.id-b.id).map(h => [h.id,h.level,h.h1,h.h2,h.h3,h.title,h.title_en]);
    const digest = createHash("sha256").update(JSON.stringify(fields)).digest("hex");
    if (digest !== data.headingDigests[alias as keyof typeof data.headingDigests])
      throw Error("Source headings changed in " + alias + ". Review the affected assignments.");
    if (values.apply) {
      const assignments = [...index];
      for (let i = 0; i < assignments.length; i += 1000)
        await conn.query(`INSERT INTO hadith_toc_canonical (toc_id,topic_id) VALUES ?
          ON DUPLICATE KEY UPDATE topic_id=VALUES(topic_id)`, [assignments.slice(i, i + 1000)]);
    }
    const [stored] = await conn.execute<RowDataPacket[]>(`SELECT t.id,m.topic_id FROM toc t JOIN books b ON b.id=t.bookId
      LEFT JOIN hadith_toc_canonical m ON m.toc_id=t.id WHERE b.alias=?`, [alias]);
    if (stored.length !== index.size || stored.some(h => h.topic_id !== index.get(h.id)))
      throw Error("Database mapping differs for " + alias);
    console.log(alias, headings.length);
  }
  // Drop the retired topics after reassigning their headings and children.
  if (values.apply) {
    await conn.query("DELETE FROM hadith_canonical_topics WHERE id IN ('daily','history','ramadan','dhul-hijjah')");
  }
  const [topics] = await conn.query<RowDataPacket[]>("SELECT id,parent_id,title,title_en FROM hadith_canonical_topics ORDER BY ordinal");
  if (topics.length !== data.topics.length || topics.some((row, index) => {
    const expected = data.topics[index];
    return row.id !== expected.id || row.parent_id !== expected.parent ||
      row.title !== expected.title || row.title_en !== expected.title_en;
  })) throw Error("Stored canonical hierarchy differs from the reviewed hierarchy");
  await conn.commit();
  if (values.apply) await invalidateReaderCache();
  if (output) {
    const csvCell = (v: unknown) => '"' + String(v ?? "").replaceAll('"', '""') + '"';
    await writeFile(output, "\uFEFF" + table.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n");
  }
} catch (error) {
  await conn.rollback();
  throw error;
} finally {
  conn.release();
  await pool.end();
}
