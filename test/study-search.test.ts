import assert from "node:assert/strict";
import test from "node:test";
import { studyFilter } from "../shared/study-search.js";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { buildIndexDocuments } = await import("../server/features/search/indexDocuments.js");
const { studyDocument } = await import("../server/features/search/studyDocuments.js");

const { irabSections } = await import("../scripts/irab/sections.js");
const verses = [
  { num: "3:131", body: "واتقوا النار التي أعدت للكافرين" },
  { num: "3:132", body: "وأطيعوا الله والرسول لعلكم ترحمون" },
  { num: "3:133", body: "وسارعوا إلى مغفرة من ربكم وجنة عرضها السماوات والأرض أعدت للمتقين" },
];
async function migratedDocuments(
  batch: {
    sourceId: string;
    book: string;
    reader_surah: number;
    reader_ayahFrom: number;
    reader_ayahTo: number;
    reader_text: string;
    bookOrdinal?: number;
  }[],
) {
  const stored = batch.flatMap((row) =>
    irabSections(
      {
        alias: row.book,
        id: row.sourceId,
        surah: row.reader_surah,
        ayahFrom: row.reader_ayahFrom,
        ayahTo: row.reader_ayahTo,
        text: row.reader_text,
      },
      new Map(verses.map((v) => [v.num, v.body])),
    ).map((section) => ({
      ...section,
      book: row.book,
      bookOrdinal: row.bookOrdinal,
      sourceId: row.sourceId,
      surah: row.reader_surah,
    })),
  );
  return buildIndexDocuments(
    "irab",
    stored.map((row, i) => ({ ...row, sourceId: String(i + 1) })),
  );
}

test("Safi splits syntax, morphology, rhetoric and benefits with their own footnotes", async () => {
  const docs = await migratedDocuments([
    {
      sourceId: "123",
      book: "irab-al-quran",
      reader_surah: 3,
      reader_ayahFrom: 131,
      reader_ayahTo: 133,
      reader_text: `(اتّقوا النار) أمر[^1] (أطيعوا الله) أمر[^2] (سارعوا) أمر
الصرف:
(عرضها) اسم
البلاغة:
في قوله «عرضها السماوات والأرض»
الفوائد:
1- «أطيعوا الله» طاعة

[^1]: الأولى
[^2]: الثانية`,
    },
  ]);
  assert.deepEqual(
    docs.map((d) => d.references),
    [["3:131"], ["3:132"], ["3:133"], ["3:133"], ["3:133"], ["3:132"]],
  );
  assert.equal(new Set(docs.map((d) => d.id)).size, docs.length);
  assert.ok(docs.every((d) => d.id === d.studyId && d.id === "irab_" + d.sourceId));
  assert.match(docs[0].original, /الأولى/);
  assert.doesNotMatch(docs[0].original, /الثانية|أطيعوا/);
  assert.equal(docs[4].url, "/quran:3:133?tab=rhetoric&entry=jadwal_123_2");
});

test("shared Safi statements retain the same footnote under both ayat", () => {
  const sections = irabSections(
    {
      id: "8",
      alias: "irab-al-quran",
      surah: 26,
      ayahFrom: 121,
      ayahTo: 122,
      text: "مرّ إعراب الآيتين مفردات وجملا[^1].\n\n[^1]: في الآيتين (67، 68) من هذه السورة.",
    },
    new Map([
      ["26:121", "إن في ذلك لآية"],
      ["26:122", "وإن ربك لهو العزيز الرحيم"],
    ]),
  );
  assert.deepEqual(
    sections.map((s) => s.ayah),
    [121, 122],
  );
  assert.equal(sections[0].content, sections[1].content);
  assert.ok(sections.every((s) => s.notes.includes("67، 68")));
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

test("Daas separates interleaved glosses, analysis and definitions", async () => {
  const docs = await migratedDocuments([
    {
      sourceId: "123",
      book: "irab-daas",
      bookOrdinal: 22,
      reader_surah: 3,
      reader_ayahFrom: 131,
      reader_ayahTo: 132,
      reader_text: "﴿النار﴾ تفسير. ﴿الرسول﴾ تفسير. ﴿واتقوا﴾ أمر[^1]. ﴿وأطيعوا﴾ أمر.\n\n[^1]: للأول",
    },
  ]);
  assert.equal(docs.length, 2);
  assert.equal(docs[1].url, "/quran:3:132?tab=grammar&entry=daas_123");
  assert.equal(docs[1].bookOrdinal, 22);
  assert.match(docs[0].original, /للأول/);
  assert.doesNotMatch(docs[1].original, /للأول|النار/);
  assert.match(docs[1].original, /الرسول.*وأطيعوا/);
});

test("a heading note on the first ayah does not move to later numbered sections", () => {
  const sections = irabSections(
    {
      id: "11",
      alias: "irab-al-quran",
      surah: 14,
      ayahFrom: 6,
      ayahTo: 8,
      text: "[^1] الإعراب:\n\n(قال) ماض.\n\n(7) (تأذّن) ماض.\n\n(8) (موسى) فاعل.\n\n[^1]: انظر الآية 49",
    },
    new Map([
      ["14:6", "وإذ قال موسى"],
      ["14:7", "وإذ تأذن ربكم"],
      ["14:8", "وقال موسى"],
    ]),
  );
  assert.deepEqual(
    sections.map((s) => s.notes),
    ["[^1]: انظر الآية 49", "", ""],
  );
});

test("a single Daas predicate for consecutive quotations belongs to both verses", () => {
  const sections = irabSections(
    {
      id: "12",
      alias: "irab-daas",
      surah: 78,
      ayahFrom: 10,
      ayahTo: 11,
      text: "﴿وجعلنا الليل لباسا﴾ ﴿وجعلنا النهار معاشا﴾ معطوفتان على ما قبلهما.",
    },
    new Map([
      ["78:10", "وجعلنا الليل لباسا"],
      ["78:11", "وجعلنا النهار معاشا"],
    ]),
  );
  assert.equal(sections.length, 2);
  assert.equal(sections[0].content, sections[1].content);
});

test("Iʿrab validates existing sections only, including footnotes and verse boundaries", async () => {
  const { validIrabRef, irabProblem } = await import("../server/features/quran/irabIntegrity.js");
  assert.ok(validIrabRef(2, 286));
  for (const [s, a] of [
    [1, 8],
    [2, 0],
    [114, 7],
    [115, 1],
    [0, 1],
  ])
    assert.ok(!validIrabRef(s, a));
  assert.equal(irabProblem("نص", ""), undefined);
  assert.equal(irabProblem("نص[^1]", "[^1]: شرح"), undefined);
  for (const [body, notes] of [
    [" ", ""],
    ["نص[^1]", ""],
    ["نص", "[^1]: شرح"],
    ["نص[^1]", "[^1]: "],
    ["نص[^1]", "[^1]: شرح\n[^1]: شرح"],
  ])
    assert.ok(irabProblem(body, notes));
});

test("Iʿrab saves target one section for cache eviction and search replacement", async () => {
  const { bodyOnly, bodyEditTags, bodyIndexScope } = await import("../server/features/search/bodyEdit.js");
  const { readerResponseTags } = await import("../shared/reader-body-tags.js");
  const { indexSources } = await import("../server/features/search/sources.js");
  assert.doesNotMatch(indexSources.irab.from, /commentary/);
  assert.ok(bodyOnly("irab", ["content", "notes"]));
  assert.deepEqual((await bodyIndexScope("irab", "42")).irab, ["42"]);
  for (const tab of ["grammar", "rhetoric"]) {
    const tags = readerResponseTags("/reader/quran/ayah-study/1/1/" + tab, {
      sections: [{ entryId: "daas_1", sectionId: "42" }],
    });
    assert.deepEqual(tags, bodyEditTags("irab", "42"));
  }
});

test("Gloss corrections retain the same search URL, ID and dictionary invalidation tag", async () => {
  const { readerResponseTags } = await import("../shared/reader-body-tags.js");
  const { bodyIndexScope } = await import("../server/features/search/bodyEdit.js");
  const row = {
    dataset: "gharib",
    sourceId: "55",
    placements: [
      { surah: 2, ayah: 255, entryId: "gloss_2_255_abc", details: { text: "القيوم", source: "كتاب · مؤلف" } },
    ],
  };
  const [before, after] = await buildIndexDocuments("studyNote", [
    { ...row, content: "الأول" },
    { ...row, content: "التصحيح" },
  ]);
  assert.equal(before.id, after.id);
  assert.equal(before.url, after.url);
  assert.equal(after.original, "التصحيح");
  assert.deepEqual((await bodyIndexScope("studyNote", "55")).studyNote, ["55"]);
  for (const path of ["/reader/quran/dictionary/word", "/reader/quran/ayah-study/2/255/gharib"])
    assert.ok(
      readerResponseTags(path, { items: [{ noteId: "55", entryId: row.placements[0].entryId }] }).includes(
        "studyNote:55",
      ),
    );
});

test("Abrogation preserves verse and reference styling without publishing editor HTML", async () => {
  const { abrogationText, abrogationMarkup } = await import("../shared/abrogation.js");
  const { studyProblem } = await import("../server/features/quran/studyNotes.js");
  const source = '<span class="book-ayah text-primary">﴿نص﴾</span><br><span class="surah-ref">[البقرة: ٢]</span>';
  assert.equal(abrogationMarkup(abrogationText(source)), source);
  assert.ok(!abrogationText(source).includes("<"));
  assert.ok(studyProblem("abrogation", "﴿نص"));
  assert.ok(studyProblem("abrogation", "نص<br>"));
  assert.ok(studyProblem("gharib", "."));
  assert.equal(abrogationMarkup("<b>نص</b>"), "&lt;b&gt;نص&lt;/b&gt;");
});
