import assert from "node:assert/strict";
import test from "node:test";
import { studyFilter } from "../shared/study-search.js";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { buildIndexDocuments } = await import("../server/features/search/indexDocuments.js");
const { studyDocument } = await import("../server/features/search/studyDocuments.js");

test("one Al-Jadwal passage becomes separate Grammar and Rhetoric results with the same range", async () => {
  const docs = await buildIndexDocuments("commentary", [
    {
      sourceId: "123",
      book: "irab-al-quran",
      reader_surah: 2,
      reader_ayahFrom: 3,
      reader_ayahTo: 5,
      reader_text: "نعت\nالبلاغة:\nاستعارة\nالفوائد:\nلام الجحود",
    },
  ]);
  assert.deepEqual(
    docs.map((d) => d.category),
    ["grammar", "rhetoric", "grammar"],
  );
  assert.deepEqual(
    docs.map((d) => d.original),
    ["نعت", "استعارة", "لام الجحود"],
  );
  assert.equal(docs[2].subtype, "الفوائد");
  assert.equal(docs[1].url, "/quran:2:3?tab=rhetoric&entry=jadwal_123_1");
  for (const doc of docs) {
    assert.deepEqual(doc.references, ["2:3", "2:4", "2:5"]);
    assert.equal(doc.studyOwner, "123");
    assert.equal(doc.corpus, "ayah_study");
  }
});

test("study filters are scoped, and Gloss resolves to the existing gharib tab", () => {
  assert.equal(studyFilter("ayah_study"), 'corpus = "ayah_study"');
  assert.equal(studyFilter("study-gloss"), '(corpus = "ayah_study" AND category = "gloss")');
  assert.equal(studyFilter("study-unknown"), undefined);
  const doc = studyDocument("gharib", "gloss_1_5_x", ["1:5"], "نَعْبُدُ", "تفسير", "مؤلف", "الطاعة مع الخضوع");
  assert.equal(doc.category, "gloss");
  assert.match(doc.normalized_text, /نعبد/);
  assert.match(doc.normalized_text, /الخضوع/);
  assert.equal(doc.url, "/quran:1:5?tab=gharib&entry=gloss_1_5_x");
});
