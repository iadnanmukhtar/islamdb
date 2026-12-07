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

test("published Community markup is reused while edits, draft views and metadata stay current", async t => {
  const {default: community} = await import("../server/features/community/services/Community.js");
  const render = t.mock.method(markdown, "renderPublic");
  const row = {
    id: 1, kind: "article", public_title: "Published title", public_markdown: "Published **body**",
    title: "Draft title", markdown: "Private draft", name: "First", custom_name: 1,
  };
  const first = community.postView(row);
  const warm = community.postView({...row, name: "Second"});
  assert.equal(render.mock.callCount(), 1);
  assert.equal(warm.feedHtml, first.feedHtml);
  assert.equal(warm.author.name, "Second");
  assert.match(community.postView(row, true).html, /Private draft/);
  assert.match(community.postView(row).html, /Published <strong>body/);
  assert.equal(community.postView({...row, public_title:"Revised title"}).shareTitle, "Revised title");
  assert.match(community.postView({...row, public_markdown:"Revised body"}).excerpt, /Revised body/);
  community.postView({...row, kind:"note"});
  assert.equal(render.mock.callCount(), 5);
});
