import assert from "node:assert/strict";
import test from "node:test";
process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { normalize, snippet, toDocument } =
  await import("../server/features/search/searchService.js");
const { publicArticle } = await import("../server/shared.js");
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
