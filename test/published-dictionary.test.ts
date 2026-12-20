import { test } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV = "production";
process.env.ISLAMDB_MYSQL_URL = "mysql://test@127.0.0.1/islamdb_test";
const { pool } = await import("../server/db.js");
const { dictionary, dictionaryCatalog, dictionaryDetails } = await import(
  "../server/features/quran/dictionary.js"
);
const { lookupWord } = await import("../server/features/mcp/word.js");
const { dictionaryResults } = await import(
  "../server/features/search/dictionaryResults.js"
);

test("a release without local files serves the published dictionary with corpus and Maʿānī data", async (t) => {
  const index = [
    { word: "وهن", headword: "وَهْنٍ", gloss: "weakness", root: "وهن" },
    { word: "طغى", headword: "طَغَى", gloss: "transgressed", root: "طغي" },
  ];
  const details = [
    {
      ...index[0],
      arabic: "الوَهْن هو الضعف",
      morphology: "التحليل الصرفي: وَهَنَ: فِعْلٌ مَاضٍ",
      commentary: ["في اللغة — ضعف القوة"],
      url: "private",
    },
    { ...index[1], arabic: "تجاوز الحد" },
  ];
  const batches: string[][] = [];
  t.mock.method(pool, "execute", async (sql: string, params: string[]) => {
    if (sql.includes("FROM quran_corpus_words"))
      return [
        [
          {
            surah: 19,
            ayah: 4,
            word: 4,
            text: "وَهَنَ",
            simple: "وهن",
            lemma: "وَهَنَ",
            stem: "وَهَنَ",
            pos: "V",
            root: "و ه ن",
            grammar_stem: "V PERF 3MS",
            parts_of_speech: "وَهَنَ",
            meaning_en: "weakened",
          },
          {
            surah: 11,
            ayah: 72,
            word: 2,
            text: "يَاوَيْلَتَى",
            simple: "ياويلتى",
            meaning_en: "woe to me",
          },
        ],
      ];
    if (sql.includes("FROM toc"))
      return [[{ num: 19, title: "مريم", ayahs: 98 }]];
    if (sql.includes("FROM quran_dictionary_maani"))
      return [
        [
          {
            surah: 19,
            ayah: 4,
            phrase: "وهن العظم",
            meaning: "ضعف",
            lookup_words: ["وهن"],
          },
        ],
      ];
    assert.match(sql, /FROM quran_dictionary_entries/);
    if (sql.includes("AS headword")) return [index];
    batches.push(params);
    return [
      details
        .filter((d) => params.includes(d.word))
        .reverse()
        .map((detail) => ({ word: detail.word, detail })),
    ];
  });
  const { catalog, imported } = await dictionaryCatalog();
  assert.equal(imported.size, 2);
  const combined = await dictionaryDetails([...catalog.values()]);
  assert.deepEqual(
    combined.map((w) => w.arabic),
    ["الوَهْن هو الضعف", undefined, "تجاوز الحد"],
  );
  assert.equal(combined[1].gloss, "woe to me");
  assert.deepEqual(batches, [["وهن", "طغى"]]);
  const result = await dictionary("وَهَنَ", true);
  const entry = result.items[0];
  assert.equal(entry.headword, "وَهْنٍ");
  assert.equal("url" in entry, false);
  assert.ok("maani" in entry);
  assert.deepEqual(entry.maani?.[0].references, ["مريم ١٩:٤"]);
  const lookup = await lookupWord("وهن", "https://example.org", 0, 10);
  assert.equal(lookup.entry?.morphology, "وَهَنَ: فِعْلٌ مَاضٍ");
  assert.deepEqual(lookup.entry?.forms?.[0].morphology, ["وَهَنَ: فِعْلٌ مَاضٍ"]);
  assert.equal(lookup.entry?.arabic, details[0].arabic);
  assert.equal(lookup.entry?.occurrences[0].ref, "19:4:4");
  assert.equal(lookup.entry?.corpus?.[0].label, "مريم ١٩:٤");
  assert.equal(lookup.entry?.corpus_source?.name, "Quranic Arabic Corpus");
  const matches = await dictionaryResults("القوة");
  assert.equal(matches.words[0]?.word, "وهن");
  assert.deepEqual(batches.at(-1), ["وهن", "طغى"]);
});

test("istiʿādhah links use the existing sense without adding Quran occurrences", async () => {
  const { createFamilies } = await import("../server/features/quran/dictionary-lemmas.js");
  const families = createFamilies();
  const token = {
    id: 35573, surah: 16, ayah: 98, word: 6, simple: "من", text: "مِنَ",
    meaning_en: "from", lemma: "مِن", pos: "P", root: null,
    stem: "مِن", grammar_stem: "P", parts_of_speech: "مِن",
  };
  families.add("من", { ...token, id: 100, lemma: "مَن", pos: "REL" });
  const from = families.add("من", token);
  families.finish();
  const opening = { ...token, surah: 1, ayah: 0, word: 3, id: 3 };
  families.linkExisting(opening);
  assert.equal(families.byId.get(3), from);
  assert.ok(from.path.endsWith("/preposition"));
  assert.deepEqual(from.refs, ["16:98"]);
  assert.equal(from.forms.get("من")?.count, 1);
  assert.equal(from.occurrences.length, 1);
  assert.equal([...from.analyses.values()][0].count, 1);
  families.linkExisting({ ...opening, id: 4, pos: "REL" });
  assert.equal(families.byId.has(4), false);
});

test("canonical lemma groups keep separate senses, examples and stable paths", async () => {
  const { createFamilies, distinctForms } = await import(
    "../server/features/quran/dictionary-lemmas.js"
  );
  const families = createFamilies();
  const add = (
    word: string,
    lemma: string | null,
    pos: string,
    text: string,
    ayah: number,
  ) =>
    families.add(word, {
      lemma,
      pos,
      text,
      id: ayah,
      word: 1,
      surah: 1,
      ayah,
      meaning_en: word,
      root: null,
      stem: text,
      grammar_stem: pos,
      parts_of_speech: text,
    });
  const prefixed = add("بجهنم", "جَهَنَّم", "PN", "بِجَهَنَّمَ", 1);
  const bare = add("جهنم", "جَهَنَّم", "PN", "جَهَنَّمَ", 2);
  add("بجهنم", "جَهَنَّم", "PN", "بِجَهَنَّمَ", 3);
  const verb = add("وهن", "وَهَنَ", "V", "وَهَنَ", 4);
  const noun = add("وهن", "وَهْن", "N", "وَهْنٍ", 5);
  const missing = add("الم", null, "INL", "الم", 6);
  const missing2 = add("حم", null, "INL", "حم", 7);
  const particle = add("ما", "مَا", "NEG", "مَا", 8);
  const relative = add("ما", "مَا", "REL", "مَا", 9);
  families.finish();
  assert.equal(prefixed, bare);
  assert.equal(decodeURIComponent(bare.path), "/quran/dictionary/جهنم");
  assert.deepEqual(
    bare.occurrences.map((o) => o.ref),
    ["1:1:1", "1:2:1", "1:3:1"],
  );
  assert.deepEqual(
    [...bare.analyses.values()].map((a) => a.count),
    [2, 1],
  );
  assert.notEqual(missing, missing2);
  assert.notEqual(particle.path, relative.path);
  assert.equal(families.byId.get(8), particle);
  assert.equal(families.byId.get(9), relative);
  assert.equal(families.choose("وهن", "وَهَنَ"), verb);
  assert.equal(families.choose("وهن", "وهن", "noun"), noun);
  assert.equal(families.choose("وهن", "وهن", "verb"), verb);
  assert.equal(families.choose("وهن", "وهن", "other"), undefined);
  const base = {
    word: "جهنم",
    headword: "جهنم",
    root: "",
    refs: [],
    gloss: "Hell",
    arabic: "اسم للنار",
    contexts: ["نار"],
    scholars: [{ text: "قول", attribution: "أ" }],
  };
  const [, form] = distinctForms([
    base,
    {
      ...base,
      word: "بجهنم",
      contexts: ["نار", "بيان"],
      scholars: [{ text: "قول", attribution: "ب" }],
    },
  ]);
  assert.deepEqual(form.meaning, []);
  assert.deepEqual(
    form.context.map((q) => q.text),
    ["بيان"],
  );
  assert.equal(form.scholars[0].attribution, "ب");
});
