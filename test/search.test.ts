import assert from "node:assert/strict";
import test from "node:test";
process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { normalize, separateArabicTerms, snippet, toDocument } =
  await import("../server/features/search/searchService.js");
const { publicArticle } = await import("../server/features/notebook/publicArticle.js");
test("normalizes vocalized search while keeping the original text and escaped snippet", () => {
  assert.equal(normalize("إِلَى الْمَدِينَةِ"), "الي المدينه");
  assert.equal(
    snippet("<b>الْمَدِينَةِ</b>", "المدينه"),
    "&lt;b&gt;<mark>الْمَدِينَةِ</mark>&lt;/b&gt;",
  );
  const doc = toDocument("record", {
    original: "الْمَدِينَةِ",
    title: "",
    book: "quran",
    corpus: "quran",
    sourceId: "22",
    url: "/quran:2:1",
    morphology: "مدن",
  });
  assert.equal(doc.original, "الْمَدِينَةِ");
  assert.ok(doc.normalized_text.includes("مدن"));
});
test("public article data removes drafting comments, private notebook links and front matter", () => {
  const markdown =
    "---\ntitle: PRIVATEFIELD\n---\nVisible\n\n%% HIDDENTEXT %%\n\n[caption](https://drive.google.com/file/d/private)";
  const article = publicArticle(markdown);
  assert.match(article.text, /Visible/);
  assert.doesNotMatch(article.html, /HIDDENTEXT|PRIVATEFIELD|drive\.google/);
  const doc = toDocument("article", {
    original: markdown,
    sourceId: "8",
    title: "Public title",
    url: "/blog/item",
    corpus: "community",
    book: "community",
  });
  assert.doesNotMatch(
    JSON.stringify(doc),
    /HIDDENTEXT|PRIVATEFIELD|drive\.google/,
  );
});

test("search excerpts prefer the strongest ordered phrase across languages", () => {
  const cases = [
    ["the", "the day of judgment", "the day of judgment"],
    ["في", "فإن كان في دينه صلبا اشتد بلاؤه", "فإن كان دينه صلبا اشتد بلاؤه"],
    ["کے", "اللہ کے رسول", "اللہ کے رسول"],
  ];
  for (const [earlyWord, query, passage] of cases) {
    const text = earlyWord + " " + "… ".repeat(180) + passage;
    const excerpt = snippet(text, query);
    assert.ok(excerpt.startsWith("…"));
    assert.ok(excerpt.replace(/<\/?mark>/g, "").includes(passage));
    assert.ok(excerpt.includes("<mark>"));
    assert.equal(snippet(text, query, true).replace(/<\/?mark>/g, ""), text);
  }
});

test("search flattens Markdown before cropping and highlighting the visible text", async () => {
  const { searchText } = await import("../server/features/search/searchText.js");
  const source = [
    "## **A _heading_**",
    "> - ==Find== [the phrase](https://example.org) in `code`.",
    "",
    "| English | Arabic |", "| --- | --- |", "| ~~old~~ | __الْعَرَبِيَّة__ |",
    "", "A note[^1] and \\[\\[تفصيل\\]\\].", "[^1]: *Explanation*",
  ].join("\n");
  const plain = searchText(source);
  assert.equal(plain, "A heading Find the phrase in code. English Arabic old الْعَرَبِيَّة A note and تفصيل. Explanation");
  assert.match(snippet(plain, "the phrase"), /<mark>the<\/mark> <mark>phrase<\/mark>/);
});

test("Quran search separates adjacent Arabic terms and preserves vocalized excerpts", () => {
  const phrase = "مِنۢ بَعْدِ وَصِيَّةࣲ";
  const query = "من بعد وصية";
  assert.equal(normalize(phrase), normalize(query));
  assert.equal(separateArabicTerms(normalize(query)), 'من "" بعد "" وصيه');
  assert.equal(separateArabicTerms('book "من بعد"'), 'book "من بعد"');
  assert.equal(separateArabicTerms("after a bequest"), "after a bequest");
  const excerpt = snippet("من " + "كلمة ".repeat(80) + phrase, query);
  assert.ok(excerpt.includes("<mark>مِنۢ</mark> <mark>بَعْدِ</mark> <mark>وَصِيَّةࣲ</mark>"));
});

test("Quran indexing uses alternate Arabic only for search and retains the reader script", () => {
  const row = {
    corpus: "quran", reader_body: "خَاصّ", reader_body_ar_alt: "بَدِيلٌ",
    original: "خَاصّ\nTranslation\nNote", morphology: "جذر", readerStamp: "stamp",
  };
  const doc = toDocument("record", row);
  assert.equal(doc.normalized_text, "بديل\ntranslation\nnote\nجذر");
  assert.equal(doc.original, row.original);
  assert.equal(JSON.parse(doc.readerPayload!).body, row.reader_body);
  for (const override of [{ reader_body_ar_alt: " " }, { reader_body_ar_alt: null }, { corpus: "hadith", virtualReferences: [] }]) {
    assert.equal(toDocument("record", { ...row, ...override }).normalized_text, "خاص\ntranslation\nnote\nجذر");
  }
});

test("Arabic phrases vary a single article or pronoun and preserve explicit syntax", async () => {
  const { arabicPhrases } = await import("../server/features/search/arabicPhrases.js");
  for (const [left, right] of [
    ["وبارك عليك وجمع", "بارك عليك وجمع"],
    ["للكتاب فضل عظيم", "الكتاب فضل عظيم"],
    ["حياة خيرا لي وتوفني", "الحياة خيرا لي وتوفني"],
    ["وبارك عليكما وجمع بينكما في خير", "وبارك عليك وجمع بينكما في خير"],
  ]) {
    for (const [query, expected] of [[left, right], [right, left]]) {
      const phrases = arabicPhrases(normalize(query));
      assert.equal(phrases[0], normalize(query));
      assert.ok(phrases.includes(normalize(expected)));
      assert.ok(phrases.length <= 9);
      assert.equal(new Set(phrases).size, phrases.length);
      for (const variant of phrases.slice(1))
        assert.equal(variant.split(" ").filter((word, i) => word !== phrases[0].split(" ")[i]).length, 1);
    }
  }
  for (const query of ['"حياة خيرا لي"', "حياة خيرا -لي", "حياة خيرا", "book حياة خيرا"])
    assert.deepEqual(arabicPhrases(normalize(query)), []);
});

test("copied RTL search links share the clean phrase and cache key", async () => {
  const { searchParams } = await import("../server/features/search/routes.js");
  const q = "وبارك عليكما وجمع بينكما في خير";
  const marked = new URLSearchParams("q=%E2%80%8Fوبارك+عليكما+وجمع+بينكما+في+خير&b=hadith");
  assert.deepEqual(searchParams(Object.fromEntries(marked)), { q, b: "hadith" });
  assert.equal(searchParams({ q: '\u2067"وَبارك\u200f عليك"\u2069' }).q, '"وَبارك عليك"');
});
