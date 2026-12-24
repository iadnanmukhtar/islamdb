// Run both text compilers, then python3 scripts/riwayah_explanations.py.
// Store an explicit null for a blocked page,
// so refreshing an edition cannot leave obsolete text visible.
import { isDeepStrictEqual } from "node:util";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pool } from "../server/db.js";
import { type Riwayah, usesCompiledEdition, pageEdition, riwayat, textEditions } from "../shared/riwayat.js";
import { root } from "./config.js";
import type { RowDataPacket } from "mysql2";

const dir = join(root, "var/qiraat-review");
const sheets = new Map<number, Map<string,string>>();
for (let page=3; page<=604; page++) {
  const sheet = JSON.parse(await readFile(join(dir, page+".json"), "utf8"));
  const anchors = new Map<string,string>();
  for (const {ref,text} of sheet.entries) anchors.set(ref,text);
  assert.equal(anchors.size, sheet.entries.length);
  assert.ok(anchors.size);
  sheets.set(page,anchors);
}
const records: [Riwayah,number,number,string,string|null][] = [];
const existingOnly = process.argv.includes("--existing-only");
const draftsOnly = process.argv.includes("--drafts-only");
const sectionsOnly = process.argv.includes("--sections-only");
for (const [,slug] of riwayat) {
  if (slug === "hafs" || ((sectionsOnly || draftsOnly) && textEditions[slug])) continue;
  const {edition,slug:sourceSlug,version,pages,errors,draftPages=[]} = JSON.parse(await readFile(join(dir,slug+".json"), "utf8"));
  if (textEditions[slug]) assert.equal(edition,textEditions[slug]);
  else assert.equal(sourceSlug,slug);
  assert.match(version,/^\d{4}-\d\d-\d\d$/);
  for (const [page,anchors] of sheets) {
    const compiled = usesCompiledEdition(slug,page);
    assert.equal(draftPages.includes(page),compiled);
    if (draftsOnly && !compiled) continue;
    const id = pageEdition(slug,page);
    assert.ok(id);
    const data = pages[page];
    if (data) {
      assert.equal(Object.keys(data).length,anchors.size);
      for (const [ref,base] of anchors) {
        const pair = data[ref];
        assert.equal(pair[0],base,ref);
        assert.ok(Array.isArray(pair) && pair.length >= 1 && pair.length <= 3);
        if (pair.length >= 2) assert.equal(typeof pair[1],"string");
        if (pair.length === 3) assert.equal(typeof pair[2],"string");
      }
    } else assert.ok(errors[page]?.length && slug !== "shubah");
    records.push([slug,page,id,version,data ? JSON.stringify(data) : null]);
  }
}
const db = await pool.getConnection();
try {
  if (!draftsOnly && !existingOnly) await db.query(`CREATE TABLE IF NOT EXISTS quran_riwayah_pages (
    riwayah VARCHAR(32) NOT NULL, page SMALLINT UNSIGNED NOT NULL,
    edition SMALLINT UNSIGNED NOT NULL, source_version CHAR(10) NOT NULL,
    page_words JSON NULL, PRIMARY KEY(riwayah,page)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  assert.ok(records.length);
  await db.beginTransaction();
  const [existing] = await db.query<RowDataPacket[]>(
    "SELECT * FROM quran_riwayah_pages WHERE riwayah IN (?)",
    [[...new Set(records.map(row=>row[0]))]]);
  const before = new Map(existing.map(row=>[row.riwayah+":"+row.page,row]));
  const pending = records.filter(([slug,page,id,version,data])=>{
    const row=before.get(slug+":"+page);
    if (existingOnly) assert.equal(row?.edition,id,"Missing or mismatched existing edition");
    if (!row) return true;
    if (usesCompiledEdition(slug,page)) assert.equal(row.edition,id,"Cannot overwrite a different edition");
    return row.edition!==id || row.source_version!==version ||
      !isDeepStrictEqual(row.page_words,data ? JSON.parse(data) : null);
  });
  console.log("Changed records",pending.length);
  for (let i=0; i<pending.length; i+=50)
    await db.query(`INSERT INTO quran_riwayah_pages (riwayah,page,edition,source_version,page_words)
      VALUES ? AS incoming ON DUPLICATE KEY UPDATE page_words=incoming.page_words,
      edition=incoming.edition,source_version=incoming.source_version`, [pending.slice(i,i+50)]);
  const [saved] = await db.query<RowDataPacket[]>("SELECT * FROM quran_riwayah_pages WHERE riwayah IN (?)", [[...new Set(records.map(row=>row[0]))]]);
  const byKey = new Map(saved.map(r => [r.riwayah+":"+r.page,r]));
  for (const [slug,page,id,version,data] of records) {
    const row = byKey.get(slug+":"+page);
    assert.equal(row?.edition,id);
    assert.equal(row?.source_version,version);
    assert.deepEqual(row?.page_words,data ? JSON.parse(String(data)) : null);
  }
  await db.commit();
  console.log("Verified",records.length,"pages including", records.filter(r=>!r[4]).length, "blocked");
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  db.release();
  await pool.end();
}
