import { buildCanonicalModel, readCanonicalHierarchy } from "../server/features/library/canonicalModel.js";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import type { RowDataPacket } from "mysql2";
import { parseArgs } from "node:util";
import { pool } from "../server/db.js";
import { editionNote } from "../server/features/search/sources.js";

// The optional output is a bilingual crosswalk for editorial review.
const { values, positionals } = parseArgs({
  options: {
    bootstrap: { type: "string" }, preview: { type: "string" },
    snapshot: { type: "string" }, outline: { type: "string" },
  },
  allowPositionals: true,
});
const input = values.preview ?? values.bootstrap;
if (input !== undefined && (!input || values.snapshot || values.preview && values.bootstrap))
  throw Error("Use --preview FILE or --bootstrap FILE separately from --snapshot FILE");
if (positionals.length > 1) throw Error("Expected at most one CSV filename");
const [output] = positionals;
const table: unknown[][] = [["source", "toc_id", "source_level", "source_h1", "source_h2", "source_h3",
  "title_ar", "title_en", "topic_id", "canonical_h1_ar", "canonical_h2_ar", "canonical_h3_ar", "canonical_h4_ar",
  "canonical_h1", "canonical_h2", "canonical_h3", "canonical_h4", "edition_note", "source_before", "source_after"]];
const conn = await pool.getConnection();
try {
  if (values.bootstrap) {
    const ddl = await readFile(new URL("../server/sql/canonical-hadith-toc.sql", import.meta.url), "utf8");
    for (const statement of ddl.split(";").map(s => s.trim()).filter(Boolean)) await conn.query(statement);
  }
  await conn.beginTransaction();
  type Snapshot = {
    topics: {id:string, parent:string|null, title:string, title_en:string}[];
    sources: Record<string, Record<string, number[]>>;
    headingDigests: Record<string,string>;
  };
  const data: Snapshot = {topics: [], sources: {}, headingDigests: {}};
  if (input) {
    Object.assign(data, JSON.parse(await readFile(input, "utf8")));
  } else {
    const { topics, sources } = await readCanonicalHierarchy(conn);
    data.topics = topics;
    for (const row of sources) {
      data.sources[row.alias] = {};
      data.headingDigests[row.alias] = row.heading_digest;
    }
    const [assignments] = await conn.query<RowDataPacket[]>(`SELECT b.alias,m.topic_id,m.toc_id FROM hadith_canonical_assignments m
      JOIN toc t ON t.id=m.toc_id JOIN books b ON b.id=t.bookId ORDER BY m.toc_id`);
    for (const row of assignments) {
      if (!Object.hasOwn(data.sources, row.alias))
        throw Error("Unregistered canonical source " + row.alias + "/" + row.toc_id);
      (data.sources[row.alias][row.topic_id] ??= []).push(row.toc_id);
    }
  }
  buildCanonicalModel(data.topics, Object.keys(data.sources), "audit");
  const paths = new Map<string, typeof data.topics>();
  for (const topic of data.topics) {
    if (!/[\u064b-\u0652]/u.test(topic.title)) throw Error("Missing tashkīl at " + topic.id);
    paths.set(topic.id, [...(topic.parent ? paths.get(topic.parent)! : []), topic]);
  }
  if (values.bootstrap) {
    // Insert only. A bootstrap must never replace subsequent editorial changes.
    await conn.query("INSERT INTO hadith_canonical_revisions VALUES (1,1)");
    await conn.query("INSERT INTO hadith_canonical_nodes (id,parent_id,ordinal,title,title_en) VALUES ?",
      [data.topics.map((t, i) => [t.id, t.parent, i + 1, t.title, t.title_en])]);
    for (const [i, alias] of Object.keys(data.sources).entries()) {
      await conn.execute("INSERT INTO hadith_canonical_sources SELECT id,?,? FROM books WHERE alias=?",
        [i+1,data.headingDigests[alias],alias]);
    }
  }
  const populated = new Set<string>();
  for (const [alias, groups] of Object.entries(data.sources)) {
    const index = new Map<number, string>();
    for (const [topic, ids] of Object.entries(groups)) {
      const path = paths.get(topic);
      if (!path) throw Error("Unknown topic " + topic);
      if (ids.length) for (const ancestor of path) populated.add(ancestor.id);
      for (const id of ids) {
        if (index.has(id)) throw Error("Duplicate assignment for " + alias + "/" + id);
        index.set(id, topic);
      }
    }
    const [headings] = await conn.execute<RowDataPacket[]>(
      `SELECT t.id,t.level,t.h1,t.h2,t.h3,t.title,t.title_en,${editionNote} editionNote FROM toc t
       JOIN books b ON b.id=t.bookId WHERE b.alias=? AND b.type='hadith' ORDER BY t.ordinal,t.id${values.bootstrap ? " FOR SHARE" : ""}`, [alias]);
    if (!headings.length) throw Error("Missing or empty hadith source " + alias);
    for (const h of headings) {
      const topic = index.get(Number(h.id));
      if (!topic) throw Error("Unmapped heading " + alias + "/" + h.id);
      if (output) {
        const [h1, h2, h3, h4] = paths.get(topic)!;
        table.push([alias, h.id, h.level, h.h1, h.h2, h.h3, h.title, h.title_en, topic,
          h1.title, h2?.title, h3?.title, h4?.title, h1.title_en, h2?.title_en, h3?.title_en, h4?.title_en,
          h.editionNote?.note, h.editionNote?.before, h.editionNote?.after]);
      }
    }
    if (index.size !== headings.length) throw Error("Obsolete heading mapping in " + alias);
    const fields = headings.sort((a, b) => a.id-b.id).map(h => [h.id,h.level,h.h1,h.h2,h.h3,h.title,h.title_en]);
    const digest = createHash("sha256").update(JSON.stringify(fields)).digest("hex");
    if (digest !== data.headingDigests[alias])
      throw Error("Source headings changed in " + alias + ". Review the affected assignments.");
    if (values.bootstrap) {
      const assignments = [...index];
      for (let i = 0; i < assignments.length; i += 1000)
        await conn.query(`INSERT INTO hadith_canonical_assignments (toc_id,topic_id) VALUES ?`, [assignments.slice(i, i + 1000)]);
    }
    console.log(alias, headings.length);
  }
  const empty = [...paths.keys()].filter(id => !populated.has(id));
  if (empty.length) throw Error("Topics without source headings: " + empty.join(", "));
  await conn.commit();
  if (values.outline) {
    const sections = data.topics.map(t => "#".repeat(paths.get(t.id)!.length) + " " + t.title + "\n\n" + t.title_en);
    await writeFile(values.outline, sections.join("\n\n") + "\n");
  }
  if (values.snapshot) await writeFile(values.snapshot, JSON.stringify(data, null, 2) + "\n");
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
