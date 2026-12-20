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
  assert.equal(lookup.entry?.arabic, details[0].arabic);
  assert.equal(lookup.entry?.occurrences[0].ref, "19:4:4");
  const matches = await dictionaryResults("القوة");
  assert.equal(matches.words[0]?.word, "وهن");
  assert.deepEqual(batches.at(-1), ["وهن", "طغى"]);
});
