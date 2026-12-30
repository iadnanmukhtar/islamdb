import assert from "node:assert/strict";
import { indexSources } from "../../server/features/search/sources.js";
import { buildIndexDocuments } from "../../server/features/search/indexDocuments.js";
import { pool, rows } from "../../server/db.js";
import { irabProblem, irabTextKey, validIrabRef } from "../../server/features/quran/irabIntegrity.js";
import { irabAliases } from "../../server/features/quran/irab.js";

try {
  const source = indexSources.irab;
  const records = await rows(
    `SELECT ${source.id} sourceId,s.bookId,${source.fields} FROM ${source.from} WHERE ${source.where} ORDER BY s.id`,
  );
  const [total] = await rows("SELECT COUNT(*) n FROM quran_irab_sections");
  assert.equal(records.length, Number(total.n), "Sections excluded from search");
  assert.deepEqual(new Set(records.map((r) => r.book)), irabAliases);
  const docs = await buildIndexDocuments("irab", records);
  assert.equal(new Set(docs.map((doc) => doc.id)).size, records.length);
  const seen = new Map<string, string>();
  const headings = new Set<string>();
  let errors = 0;
  for (const [i, r] of records.entries()) {
    const doc = docs[i];
    const ref = r.surah + ":" + r.ayah;
    assert(doc.original.trim() && doc.studyId === doc.id && doc.sourceId === String(r.sourceId));
    assert.deepEqual(doc.references, [ref]);
    assert(r.entryId && doc.url === "/quran:" + ref + "?tab=" + doc.tab + "&entry=" + r.entryId);
    const key = [r.bookId, r.surah, r.ayah, r.title].join(":");
    const body = key + ":" + irabTextKey(r.content);
    const problem = !validIrabRef(r.surah, r.ayah)
      ? "Invalid ayah"
      : !r.title.trim()
        ? "Missing title"
        : seen.has(body)
          ? "Duplicate of " + seen.get(body)
          : irabProblem(r.content, r.notes);
    if (problem) {
      console.error(r.sourceId, key, problem);
      errors++;
    }
    seen.set(body, r.sourceId);
    headings.add(key);
  }
  console.log({ sections: records.length, repeatedHeadings: records.length - headings.size, errors });
  if (errors) process.exitCode = 1;
} finally {
  await pool.end();
}
