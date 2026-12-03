import assert from "node:assert/strict";
import test from "node:test";
process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { normalize, snippet, toDocument } =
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
