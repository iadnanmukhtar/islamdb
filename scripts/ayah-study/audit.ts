import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";
import assert from "node:assert/strict";
import { pool, rows } from "../../server/db.js";
import { indexSources } from "../../server/features/search/sources.js";
import { buildIndexDocuments, indexDocumentsById } from "../../server/features/search/indexDocuments.js";
import { rhetoricKey, studyProblem, studyDatasets, studyNotes } from "../../server/features/quran/studyNotes.js";
import { validIrabRef } from "../../server/features/quran/irabIntegrity.js";

const conn = await pool.getConnection();
try {
  const s = indexSources.studyNote;
  const batch = await rows(`SELECT ${s.id} sourceId,${s.fields} FROM ${s.from} WHERE ${s.where} ORDER BY n.id`);
  const docs = await buildIndexDocuments("studyNote", batch);
  const [stats] = await rows(
    "SELECT (SELECT COUNT(*) FROM quran_study_notes WHERE meta->'$.mergedInto' IS NULL) notes,COUNT(*) links FROM quran_study_links",
  );
  assert.equal(docs.length, Number(stats.notes));
  assert.equal(new Set(docs.map((doc) => doc.id)).size, docs.length);
  const keys = new Set<string>();
  const seen = new Set<string>();
  let shared = 0;
  for (const [i, r] of batch.entries()) {
    const doc = docs[i];
    assert(studyDatasets.includes(r.dataset));
    assert(!studyProblem(r.dataset, r.content), r.sourceId);
    assert(doc.original.trim() && doc.studyId === doc.id && doc.sourceId === r.sourceId);
    assert(doc.url.endsWith("&entry=" + r.placements[0].entryId));
    assert.equal(doc.references?.length, r.placements.length);
    if (r.placements.length > 1) {
      assert(["rhetoric", "mujtaba"].includes(r.dataset));
      if (r.dataset === "mujtaba") {
        assert(!r.placements[0].details.sharedFrom);
        for (const p of r.placements.slice(1)) assert.equal(p.details.sharedFrom, doc.references![0]);
      }
      shared++;
    }
    if (r.dataset === "rhetoric") {
      const key = rhetoricKey(r.content);
      assert(!seen.has(key), "Duplicate rhetoric note " + r.sourceId);
      seen.add(key);
    }
    for (const p of r.placements) {
      const { surah, ayah, entryId, details } = p;
      assert(validIrabRef(surah, ayah));
      const key = surah + ":" + ayah + "/" + entryId;
      assert(!keys.has(key), key);
      keys.add(key);
      if (r.dataset === "rhetoric") assert(details.sources.length);
      if (r.dataset === "gharib") assert(details.source && details.text && details.book);
      if (r.dataset === "abrogation") assert(r.meta.title && r.meta.author && details.page);
    }
  }
  assert.equal(keys.size, Number(stats.links));
  const lemmas = await rows(`SELECT l.entryId,l.lemma,w.lemma corpusLemma
    FROM quran_study_links l LEFT JOIN quran_corpus_words w
    ON w.surah=l.surah AND w.ayah=l.ayah AND w.word=CAST(l.details->>'$.word' AS UNSIGNED)
    WHERE l.dataset='gharib' AND l.lemma IS NOT NULL`);
  for (const item of lemmas) assert.equal(item.lemma, item.corpusLemma?.normalize("NFC"), item.entryId);
  const [broken] = await rows(`SELECT COUNT(*) n FROM quran_study_notes n LEFT JOIN quran_study_notes target
    ON target.id=n.meta->>'$.mergedInto' AND target.dataset=n.dataset
    WHERE n.meta->'$.mergedInto' IS NOT NULL AND (target.id IS NULL OR target.meta->'$.mergedInto' IS NOT NULL)`);
  assert.equal(Number(broken.n), 0);
  for (const dataset of studyDatasets) {
    const subset = batch.filter((row) => row.dataset === dataset);
    assert(subset.length);
    const first = subset[0];
    const [doc] = await indexDocumentsById(conn, "studyNote", [first.sourceId]);
    assert.deepEqual(doc, docs[batch.indexOf(first)]);
    const entries = await studyNotes(dataset, doc.references![0]);
    assert(entries.some((e) => e.noteId === first.sourceId && doc.url.endsWith(e.entryId)));
    console.log(dataset, subset.length);
  }
  const [coverage] = await rows(`SELECT COUNT(*) ayat, SUM(l.noteId IS NULL) withoutConcise,
    SUM(l.noteId IS NULL AND NOT EXISTS (
      SELECT 1 FROM quran_irab_sections s WHERE s.surah=h.h1 AND s.ayah=h.numInChapter
      AND s.title LIKE 'الإعراب%')) withoutSyntax
    FROM hadiths h LEFT JOIN quran_study_links l ON l.dataset='mujtaba'
      AND l.surah=h.h1 AND l.ayah=h.numInChapter
    WHERE h.bookId=0 AND h.numInChapter>0`);
  console.log({ coverage, linkedGlosses: lemmas.length });
  assert.equal(Number(coverage.ayat), CANONICAL_AYAH_COUNTS.reduce((sum, count) => sum + count, 0));
  assert.equal(Number(coverage.withoutSyntax), 0, "Missing syntax across all grammar sources");
  console.log({ docs: docs.length, links: keys.size, shared });
} finally {
  conn.release();
  await pool.end();
}
