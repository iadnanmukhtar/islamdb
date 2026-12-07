import assert from "node:assert/strict";
import test from "node:test";
import {load} from "cheerio";

process.env.ISLAMDB_MYSQL_URL = "mysql://fixture@127.0.0.1:1/islamdb_test";
const {renderHadith, renderPassageFields} = await import("../server/features/reader/renderedPassages.js");
const {default: markdown} = await import("../server/features/notebook/services/ContentMarkdown.js");

test("hadith and sharh use the public document grammar and keep authored source intact", () => {
  const body = "---\n\n> [!TIP]\n> *قال* **again**[^edition] and again[^edition].\n\n%% Private drafting text %%";
  const footnote = "[^edition]: Printed edition.";
  const source = body + "\n\n" + footnote;
  const report = {body_en: body, footnote_en: footnote, note_en: "A collection note", rendered: {} as Record<string,string>};
  const explanation = {text_en: source, rendered: {} as Record<string,string>};
  renderHadith(report);
  renderPassageFields(explanation, ["text"]);
  const standard = markdown.renderPublic(source, "passage");
  assert.equal(report.rendered.body_en, standard);
  assert.equal(explanation.rendered.text_en, standard);
  assert.equal(report.body_en, body);
  assert.equal(report.footnote_en, footnote);
  assert.equal(report.rendered.footnote_en, undefined);
  assert.match(report.rendered.note_en, /A collection note/);
  const $ = load(standard, null, false);
  assert.ok($.root().children().first().is("hr"));
  assert.equal($(".markdown-callout .source-prophetic-speech .notebook-arabic").text(), "قال");
  assert.equal($(".footnote-item").length, 1);
  assert.equal($(".footnote-backref").length, 2);
  assert.ok(!$.text().includes("Private drafting text"));
});

test("Arabic backticks use the Arabic text font across public Markdown and tafsir", async () => {
  const {default: tafsir} = await import("../server/features/quran/services/Tafsir.js");
  const source = "Say `أَعُوذُ` or `word قال <img>`. Use `echo` here.\n\n```\nقال\n```";
  for (const rendered of [markdown.renderPublic(source), tafsir.renderCommentaryText(source, "", "md")]) {
    const $ = load(rendered, null, false);
    assert.deepEqual($("span.markdown-inline-arabic[lang=ar]").map((_, el) => $(el).text()).get(), ["أَعُوذُ", "قال"]);
    assert.equal($("p code").text(), "echo");
    assert.equal($("pre code").text().trim(), "قال");
    assert.equal($("img").length, 0);
    assert.ok($("p").text().includes("word قال <img>"));
  }
});
