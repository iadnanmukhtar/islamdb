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

test("inline colors preserve formatting and Arabic direction without coloring literal syntax", async () => {
  const source = "{**Key**}{RoyalBlue}{word}{#Fa0}\n\n{الصبر}{#ff0000}";
  const $ = load(markdown.renderPublic(source, "passage"), null, false);
  assert.equal($("strong").parent().attr("style"), "color:royalblue");
  assert.equal($("span[style]").eq(1).attr("style"), "color:#fa0");
  assert.equal($('p[dir="rtl"] span[style]').attr("style"), "color:#ff0000");
  const literal = "{two\nlines}{red} {x}{unknown} {x}{#abcd} {x}{red;background:black} \\{x}{red} `{x}{red}`";
  const invalid = load(markdown.renderPublic(literal, "passage"), null, false);
  assert.equal(invalid("[style]").length, 0);
  assert.equal(invalid("code").text(), "{x}{red}");
  const {default: identity} = await import("../server/features/notebook/services/ContentIdentity.js");
  assert.equal(identity.excerpt(source), "Keyword الصبر");
});

test("Tafsir, EPUB, notes and public passages agree on inline colors", async () => {
  const {default: tafsir} = await import("../server/features/quran/services/Tafsir.js");
  const {description} = await import("../server/features/library/epub-passages.js");
  const source = "{[Read](https://example.org)}{Teal} {**قال**}{#AbC} {x}{inherit}";
  for (const output of [tafsir.renderCommentaryText(source, "", "md"), description(source),
    markdown.render(source), markdown.renderPublic(source)]) {
    const $ = load(output, null, false);
    assert.equal($('span[style="color:teal"] a').text(), "Read");
    assert.equal($('span[style="color:#abc"] strong').text(), "قال");
    assert.ok($.text().includes("{x}{inherit}"));
  }
});
