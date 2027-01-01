// node --import tsx scripts/apply-surah-intros.mjs [--apply | --restore]
// Keep stage.json with the exact source paragraphs for guarded rollback.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { pool } from "../server/db.ts";
import { emptyEditScope } from "../server/features/search/editScope.ts";
import {
  queueEditIndex,
  runEditIndex,
} from "../server/features/search/contentIndex.ts";
import { indexDocumentsById } from "../server/features/search/indexDocuments.ts";
import { original, prepare } from "./surah-sections.mjs";
const dir = "var/surah-review/";
const { records, sha256 } = JSON.parse(readFileSync(dir + "stage.json"));
const articles = JSON.parse(readFileSync(dir + "prepared.json"));
assert.deepEqual(
  articles,
  records.map((r) => prepare(r)),
);
assert.equal(articles.length, 114);
const mode = process.argv[2];
const previous = process.argv[3] && JSON.parse(readFileSync(process.argv[3]));
if (previous) assert(mode === "--apply" && previous.length === 114);
assert([undefined, "--apply", "--restore"].includes(mode));
const conn = await pool.getConnection();
let job;
try {
  await conn.beginTransaction();
  const read = async (lock = false) =>
    (
      await conn.query(`SELECT t.id,t.h2,t.intro FROM toc t JOIN books b ON t.bookId=b.id
    WHERE b.alias='quran' AND t.level=2 AND t.h1=0 ORDER BY t.h2 ${lock ? "FOR UPDATE" : ""}`)
    )[0];
  const current = await read(!!mode);
  assert.equal(current.length, 114);
  const scope = emptyEditScope();
  const updates = [];
  for (const [i, row] of current.entries()) {
    const a = articles[i];
    assert(+row.h2 === a.n && +row.id === +a.id);
    if (previous) assert(previous[i].id === a.id && previous[i].n === a.n);
    const before = previous ? previous[i].intro : original(records[i].sections);
    const [expected, next] =
      mode === "--restore" ? [a.intro, before] : [before, a.intro];
    if (row.intro === next) continue;
    assert(row.intro === expected, "Changed introduction " + a.n);
    updates.push([next, row.id]);
    scope.intro.push(String(row.id));
  }
  console.log(updates.length, "pending introductions");
  if (mode && updates.length) {
    const backup = dir + "original-" + sha256 + ".json";
    if (!existsSync(backup))
      writeFileSync(
        backup,
        JSON.stringify(
          records.map((r) => ({ id: r.id, intro: original(r.sections) })),
        ),
        { flag: "wx" },
      );
    for (const values of updates)
      await conn.execute("UPDATE toc SET intro=? WHERE id=?", values);
    const saved = await read();
    for (const [i, row] of saved.entries())
      assert(
        row.intro ===
          (mode === "--restore"
            ? original(records[i].sections)
            : articles[i].intro),
      );
    const docs = await indexDocumentsById(conn, "intro", scope.intro);
    assert.equal(docs.length, updates.length);
    for (const d of docs)
      assert.equal(
        d.url,
        "/quran/" +
          articles.find((a) => String(a.id) === String(d.sourceId)).n + "/introduction",
      );
    job = await queueEditIndex(conn, { ...scope, bodyBatch: true });
    await conn.commit();
    console.log("Committed and verified", docs.length, "search job", job);
  } else await conn.rollback();
} catch (e) {
  await conn.rollback();
  throw e;
} finally {
  conn.release();
  if (!job) await pool.end();
}
if (job)
  try {
    console.log("Index completed", await runEditIndex(job));
  } finally {
    await pool.end();
  }
