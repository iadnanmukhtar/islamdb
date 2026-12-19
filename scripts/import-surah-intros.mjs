// npx tsx scripts/import-surah-intros.mjs [directory containing the 342 original HTML files] [--apply]
import mysql from "mysql2/promise";
import { connection } from "./config.ts";
import { authoredIntroduction } from "../server/features/search/sources.ts";
import { readFile } from "node:fs/promises";
import { load } from "cheerio";
import assert from "node:assert/strict";

const directory = process.argv.slice(2).find(arg => !arg.startsWith("--"));
const articles = [];
const clean = text => text.replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ").trim();
async function source(prefix, n) {
  const file = prefix + n + ".html";
  const url = "https://e-quran.com/" + file;
  const html = directory ? await readFile(directory + "/" + file) :
    await fetch(url).then(response => {
      assert(response.ok, url);
      return response.text();
    });
  const $ = load(html);
  assert.equal($('link[rel="canonical"]').attr("href"), url);
  $("br").replaceWith(" ");
  return $;
}

for (let n = 1; n <= 114; n++) {
  const [overview, outline, reports] = await Promise.all(["tareef", "madm", "noz"].map(p => source(p, n)));
  const title = clean(overview("h1").text()).replace(/^تعريف /, "");
  const sections = { introduction: [], outline: [], revelation: [] };
  const overviewLines = new Set();
  function add(key, source, heading, body) {
    const children = body.children();
    const paragraphs = children.map(i => clean(children.eq(i).text())).get().filter(Boolean);
    assert.equal(clean(body.text()).replace(/\s/g, ""), paragraphs.join("").replace(/\s/g, ""), source + n);
    // Preserve repetitions inside each work, including repeated ayahs.
    if (paragraphs[0] === title) paragraphs.shift();
    const lines = source === "tareef" ? paragraphs : paragraphs.filter(line => !overviewLines.has(line));
    if (source === "tareef") for (const line of lines) overviewLines.add(line);
    if (lines.length) sections[key].push({ source, heading, lines });
  }
  overview("#tareefContent section").each((_, el) => {
    const key = { naming: "introduction", definition: "introduction", virtue: "introduction",
      topics: "outline", revelation: "revelation" }[el.attribs.id];
    assert(key);
    add(key, "tareef", clean(overview(el).find("h2").text()), overview(el).find(".tareef-topic-body"));
  });
  add("outline", "madm", clean(outline("h1").text()), outline("#madmContent"));
  const body = reports(".surahDetails > div");
  if (clean(body.text()).startsWith("لا يوجد أسباب نزول لهذه السورة"))
    body.html("<p>لا تسرد صفحة أسباب النزول في المصحف الإلكتروني روايات لهذه السورة.</p>");
  add("revelation", "noz", clean(reports("h1").text()), body);
  assert(title && sections.introduction.length && sections.outline.some(b => b.source === "madm") && body.text().trim() && sections.revelation.length, String(n));
  const parts = [];
  for (const [key, blocks] of Object.entries(sections)) {
    if (key === "revelation") parts.push("ورود الروايات هنا لا يعني الحكم بصحتها.");
    for (const block of blocks) parts.push("### " + block.heading, ...block.lines);
  }
  const intro = parts.join("\n\n");
  assert(!/e-quran\.com/i.test(intro), "Unexpected external source link in surah " + n);
  articles.push(intro);
}

assert(connection);
const db = await mysql.createConnection(connection);
try {
  await db.beginTransaction();
  const [[book]] = await db.query("SELECT id FROM books WHERE alias='quran' AND type='quran' FOR UPDATE");
  const [surahs] = await db.query(
    "SELECT h1,title,title_en FROM toc WHERE bookId=? AND level=1 AND quran_subdivision IS NULL AND h1>0 ORDER BY h1", [book.id]);
  assert.equal(surahs.length, articles.length);
  const expected = surahs.map((s, i) => {
    assert.equal(Number(s.h1), i + 1);
    return [i + 1, s.title, s.title_en, articles[i]];
  });
  const [existing] = await db.query("SELECT id FROM toc WHERE bookId=? AND h1=0 FOR UPDATE", [book.id]);
  if (!existing.length && process.argv.includes("--apply")) {
    // Sort before the first ayah without renumbering any existing Quran headings.
    await db.query("INSERT INTO toc (bookId,level,h1,ordinal,h2,title,title_en,intro,count) VALUES ?",
      [expected.map(row => [book.id, 2, 0, row[0] - articles.length - 1, ...row, 0])]);
  }
  if (existing.length || process.argv.includes("--apply")) {
    const [saved] = await db.query(
      `SELECT t.id,t.h2,t.title,t.title_en,t.intro FROM toc t WHERE t.bookId=? AND ${authoredIntroduction} ORDER BY t.h2,t.ordinal,t.id`, [book.id]);
    assert.equal(saved.length, expected.length);
    saved.forEach((r, i) => assert.deepEqual([Number(r.h2), r.title, r.title_en, r.intro], expected[i], "Article " + (i + 1)));
    console.log("Verified", saved.length, "articles", saved[0].id, saved.at(-1).id);
  } else console.log("Prepared", articles.length, "articles. Use --apply to insert.");
  await db.commit();
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
