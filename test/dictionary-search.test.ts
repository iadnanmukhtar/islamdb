import test from "node:test";
import assert from "node:assert/strict";
import {
  dictionaryDocument,
  dictionaryQuery,
  rankWordDocuments,
  wordResult,
  interleaveWords,
} from "../server/features/search/dictionaryResults.js";
import { corpusAliases } from "../shared/dictionary-key.js";
import {
  validateToolArguments,
  TOOLS,
} from "../server/features/mcp/services/toolSchemas.js";

const word = dictionaryDocument({
  word: "طغى",
  headword: "طَغَى",
  root: "طغي",
  gloss: "transgressed",
  refs: [],
  arabic: "تجاوز الحد في العصيان",
  glosses: ["exceeded"],
  morphology: "فِعْلٌ مَاضٍ",
  commentary: [
    "في اللغة — جاوز",
    "في القرآن الكريم — العتو",
    "فائدة — الزيادة",
  ],
  scholars: [{ text: "<نص>", attribution: "الراغب" }],
  maani: [
    { phrase: "طغى الماء", meaning: "ارتفع", references: ["الحاقة ٦٩:١١"] },
  ],
});

test("word results search the full entry and show the matching escaped passage", () => {
  for (const q of [
    "طَغَى",
    "طغي",
    "EXCEEDED",
    "فعل ماض",
    "جاوز",
    "العتو",
    "الزيادة",
    "الراغب",
    "ارتفع",
    '"تجاوز الحد"',
  ]) {
    assert.deepEqual(rankWordDocuments([word], q), [word], q);
  }
  for (const q of ['"تجاوز العصيان"', "العصيان غائب", "٦٩:١١"])
    assert.deepEqual(rankWordDocuments([word], q), []);
  assert.match(wordResult(word, "الراغب").fragments[0].html, /&lt;نص&gt;/);
  assert.match(wordResult(word, "ارتفع").fragments[0].html, /الحاقة ٦٩:١١/);
  assert.match(wordResult(word, "exceeded").titleEn, /<mark>exceeded<\/mark>/);
  assert.equal(
    decodeURIComponent(wordResult(word, "طغى").url),
    "/quran/dictionary/طغى",
  );
});
test("exact spellings precede contains matches, including corpus-only words", () => {
  const docs = ["الصراط", "صراط"].map((word) =>
    dictionaryDocument({
      word,
      headword: word,
      gloss: "path",
      root: "صرط",
      refs: [],
    }),
  );
  assert.deepEqual(rankWordDocuments(docs, "صراط"), [docs[1], docs[0]]);
  assert.deepEqual(rankWordDocuments(docs, '"صراط"'), [docs[1]]);
});
test("search resolves a vocalized corpus spelling and uses it for highlighting", () => {
  const { resolve } = corpusAliases([
    { text: "مَٰلِكِ", simple: "مالك" },
    { text: "مَلِكِ", simple: "ملك" },
  ]);
  const entries = new Map(
    ["ملك", "مالك"].map((word) => [
      word,
      { word, headword: word, root: "ملك", gloss: "", refs: [] },
    ]),
  );
  const docs = [...entries.values()].map(dictionaryDocument);
  for (const input of ["مَٰلِكِ", '"مَٰلِكِ"', "ملك"]) {
    const query = dictionaryQuery(input, (q) => resolve(entries, q));
    const [first] = rankWordDocuments(docs, query);
    const expected = input === "ملك" ? "ملك" : "مالك";
    assert.equal(first.word, expected);
    assert.equal(
      wordResult(first, query).titleAr,
      "<mark>" + expected + "</mark>",
    );
  }
});
test("prefixes and infixes stay ahead of definitions and incidental mentions", () => {
  const example = (word: string, arabic?: string, commentary?: string[]) =>
    dictionaryDocument({
      word,
      headword: word,
      root: "",
      gloss: "",
      refs: [],
      arabic,
      commentary,
    });
  const docs = [
    example("آيات", undefined, ["ذكر كتاب"]),
    example("أثر", "كتاب قديم"),
    example("الكتاب"),
    example("كتابك"),
    example("كتاب"),
  ];
  assert.deepEqual(
    rankWordDocuments(docs, "كتاب").map((d) => d.word),
    ["كتاب", "كتابك", "الكتاب", "أثر", "آيات"],
  );
  assert.deepEqual(
    rankWordDocuments(docs, '"كتاب"').map((d) => d.word),
    ["كتاب", "أثر", "آيات"],
  );
});
test("a late exact match survives the reader result limit for common terms", () => {
  const docs = Array.from({ length: 1050 }, (_, i) =>
    dictionaryDocument({
      word: "مثال" + i,
      headword: "مثال",
      root: "",
      gloss: "",
      refs: [],
      commentary: ["طغى"],
    }),
  );
  const results = rankWordDocuments([...docs, word], "طغى");
  assert.equal(results[0], word);
  assert.equal(results.length, 1000);
});
test("pages preserve scripture order and include each word once", () => {
  const hits = Array.from({ length: 12 }, (_, i) => i);
  const merged = interleaveWords(hits, ["a", "b", "c"]);
  assert.deepEqual(merged.slice(0, 2), [{ word: "a" }, { hit: 0 }]);
  assert.deepEqual(merged.slice(9, 12), [
    { hit: 8 },
    { word: "b" },
    { hit: 9 },
  ]);
  assert.deepEqual(merged.at(-1), { word: "c" });
  assert.deepEqual(
    merged.flatMap((x) => ("hit" in x ? [x.hit] : [])),
    hits,
  );
});
test("dictionary excerpts favor exact phrases and ignore embedded terms", () => {
  const doc = dictionaryDocument({
    word: "كتاب",
    headword: "كتاب",
    root: "",
    gloss: "the book",
    glosses: ["book"],
    refs: [],
    arabic: "الماء تجاوز فاض ثم الحد",
    commentary: ["تجاوز الحد في العصيان"],
  });
  assert.deepEqual(rankWordDocuments([doc], "ماء"), []);
  assert.deepEqual(rankWordDocuments([doc], '"book book"'), []);
  assert.equal(wordResult(doc, "book").titleEn, "<mark>book</mark>");
  assert.match(wordResult(doc, '"تجاوز الحد"').fragments[0].html, /العصيان/);
});
test("MCP advertises one bounded dictionary lookup tool", () => {
  const name = "lookup_quran_word";
  assert.equal(TOOLS.filter((t) => t.name === name).length, 1);
  validateToolArguments(name, { word: "طَغَى", offset: 1, limit: 2 });
  for (const args of [
    {},
    { word: "" },
    { word: "path", limit: 21 },
    { word: "path", offset: -1 },
    { word: "x", extra: true },
  ])
    assert.throws(() => validateToolArguments(name, args));
});

test("dictionary search ranks exact spelling before hamzah equivalents and infixes", () => {
  const docs = ["إن", "أن", "مؤمن", "الملائكة", "بإبراهيم", "إبراهيم"].map(
    (word) =>
      dictionaryDocument({
        word,
        headword: word,
        root: "",
        gloss: "",
        refs: [],
      }),
  );
  const matches = (q: string) => rankWordDocuments(docs, q).map((d) => d.word);
  assert.deepEqual(matches("أن").slice(0, 2), ["أن", "إن"]);
  assert.deepEqual(matches("مومن"), ["مؤمن"]);
  assert.deepEqual(matches("ملايكة"), ["الملائكة"]);
  assert.deepEqual(matches("ابراهيم"), ["إبراهيم", "بإبراهيم"]);
});

test("Quran scope leads with ayat and keeps dictionary matches across page boundaries", () => {
  const hits = Array.from({length: 25}, (_, i) => i);
  const words = ["a", "b", "c"];
  const merged = interleaveWords(hits, words, 3);
  assert.deepEqual(merged.slice(0, 4), [{hit: 0}, {hit: 1}, {hit: 2}, {word: "a"}]);
  assert.deepEqual(merged.flatMap(item => "hit" in item ? [item.hit] : []), hits);
  assert.deepEqual(merged.flatMap(item => "word" in item ? [item.word] : []), words);
  assert.deepEqual(interleaveWords([0], words, 1).slice(0, 2), [{hit: 0}, {word: "a"}]);
});
