import { canonicalTest } from "./canonicalFixture.js";
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import AdmZip from "adm-zip";
import { load } from "cheerio";
import { pool, settings } from "../server/db.js";
import { bookDownload } from "../server/features/library/bookDownloads.js";

type Row = Record<string, unknown>;
async function fixture(t: TestContext, type: string, records: Row[], alias = "test-book") {
  const dir = await mkdtemp(join(tmpdir(), "islamdb-export-"));
  const owner = {id:17, alias, type, virtual:Number(type === "hadith"), name_en:"Test", description:"Fixture description", revision:"1", surah_dir:0};
  const source = {
    revision:1, scans:0, quranReads:0, parentReads:0, basmalahReads:0,
    revisions:new Map<number, number>(), headingBooks:[] as number[],
    introductions:[] as Row[], introductionReads:0, entriesSql:"",
    verses:[] as Row[], parents:[] as Row[], headings:[] as Row[], passages:[] as Row[],
  };
  const conn = {
    execute: async (sql: string, args: unknown[]) => {
      if (sql.includes("FROM toc t")) {
        assert.deepEqual(args, [owner.id]);
        source.introductionReads++;
        return [source.introductions];
      }
      if (sql.includes("FROM hadiths_commentary")) {
        assert.equal(args[0], owner.id);
        source.basmalahReads++;
        return [[{text_en:"Translation opening[^1]"}]];
      }
      return [[{...owner}]];
    },
    query: async (sql: string, args: number[][]) => {
      if (sql.includes("GET_LOCK")) return [[{acquired:1}]];
      if (sql.includes("membership")) return [[]];
      if (sql.includes("content_lastmod")) return [args[0].map(id => ({id,revision:source.revisions.get(id) ?? source.revision}))];
      if (sql.includes("FROM toc")) {
        if (sql.includes("level IN (2,3)")) return [source.passages];
        source.headingBooks = args[0];
        return [source.headings];
      }
      if (sql.includes("FROM hadiths WHERE bookId=0")) {
        source.quranReads++;
        return [source.verses];
      }
      if (sql.includes("WHERE h.id IN")) {
        source.parentReads++;
        return [source.parents.filter(p => args[0].includes(Number(p.id)))];
      }
      return [[]];
    },
    commit: async () => {}, rollback: async () => {}, release: () => {},
    connection: {query: (sql: string) => ({stream: () => {
      source.entriesSql = sql;
      source.scans++;
      return Readable.from(records);
    }})},
  };
  t.mock.method(pool, "getConnection", async () => conn);
  const {stateDir, publicOrigin} = settings.publication;
  Object.assign(settings.publication, {stateDir:dir, publicOrigin:"https://hadithunlocked.com"});
  t.after(async () => {
    Object.assign(settings.publication, {stateDir, publicOrigin});
    await rm(dir, {recursive:true, force:true});
  });
  async function get(format: "json" | "epub") {
    const {file, digest, edition} = await bookDownload(owner.alias, format);
    try {
      assert.equal(edition, format === "json" ? "json" : "reader12");
      return {digest, inode:(await file.stat()).ino, data:await file.readFile()};
    } finally { await file.close(); }
  }
  async function epub() {
    const result = await get("epub");
    const zip = new AdmZip(result.data);
    const chapter = (n = 1) => load(zip.readAsText("book/" + n + ".xhtml"), {xmlMode:true});
    const nav = load(zip.readAsText("book/nav.xhtml"), {xmlMode:true});
    assert.equal(nav("nav").attr("data-book-type"), type);
    const ids = nav("[data-items]").toArray().flatMap(node => nav(node).attr("data-items")!.split(" "));
    assert.equal(new Set(ids).size, ids.length, "each page has its own anchor");
    for (const node of nav("nav a[data-level]:not([data-items])").toArray()) {
      const [file, anchor] = nav(node).attr("href")!.split("#");
      assert.ok(ids.includes(anchor));
      assert.equal(chapter(parseInt(file))("#" + anchor).length, 1);
    }
    return {...result, zip, chapter, nav};
  }
  return {source, owner, get, epub};
}

test("JSON and EPUB number only authored articles, independent of chapter-zero slots", async t => {
  const {source, get, epub} = await fixture(t, "hadith", [{id:1, num:"1", body:"First report"}], "hisn");
  source.introductions = [
    {id:40, h2:"0.00", title_en:"Preface", intro:"المقدمة"},
    {id:43, h2:"14.00", title_en:"Remembrance", intro:"الذكر"},
  ];
  const data = JSON.parse((await get("json")).data.toString());
  assert.deepEqual(data.introductionChapter.sections, [40,43]);
  assert.deepEqual(data.introductions.map((a:Row) => [a.h2,a.href]), [[1,"/hisn/introduction/1"],[2,"/hisn/introduction/2"]]);
  const {nav,chapter} = await epub();
  assert.deepEqual(nav('[data-chapter="introduction"]').first().parent().find('a[data-level="2"]')
    .map((_, el) => nav(el).text()).get(), ["1. Preface","2. Remembrance"]);
  assert.equal(chapter(2)("#intro-43 h2 a").attr("href"), "https://hadithunlocked.com/hisn/introduction/2");
  assert.equal(chapter(3)("article").attr("data-ref"), "1");
});

test("book files survive revalidation, share cold work and follow virtual source edits", async t => {
  const records: Row[] = [{id:1, num:"1a", sourceBookId:2, body:"سلام ﴿قُلْ *هُوَ* اللَّهُ أَحَدٌ﴾",
    title_en:"Title", chain_en:"A > B[^7]", body_en:"One[^7] and again[^7].", footnotes_en:"[^7]: English note.", footnote:"ملاحظة", gradeText:"Grade"}];
  const {get, source, owner} = await fixture(t, "hadith", records);
  const [json, epub] = await Promise.all([get("json"),get("epub")]);
  assert.equal(source.scans, 1);
  assert.equal(JSON.parse(json.data.toString()).entries[0].num, "1a");
  const zip = new AdmZip(epub.data);
  assert.equal(zip.readAsText("mimetype"), "application/epub+zip");
  const chapter = zip.readAsText("book/1.xhtml");
  const $ = load(chapter, {xmlMode:true});
  assert.equal($("article").attr("data-ref"), "1a");
  assert.match($(".epub-title").text(), /Title/);
  assert.match($(".epub-chain").text(), /A > B7/);
  assert.match($(".epub-body").text(), /One7 and again7/);
  assert.match($(".epub-grade").text(), /Grade/);
  assert.match(chapter, /سلام/);
  const typography = zip.readAsText("book/typography.css");
  assert.match(typography, /\.epub-body h1, \.epub-commentary h1 \{ font-size: 1\.55em;/);
  assert.match(typography, /\.epub-body h6, \.epub-commentary h6 \{ font-size: 1em;/);
  assert.match(typography, /aside \{ border-top: [^}]*font-size: \.84em;/);
  assert.match(typography, /\.markdown-inline-arabic \{ font-size: 1\.3em;/);
  assert.match(chapter, /class="quran-ayah" lang="ar">﴿قُلْ/);
  assert.match(chapter, /<em><span class="quran-ayah" lang="ar">هُوَ/);
  assert.ok(zip.getEntry("book/fonts/kitab-base.woff2"));
  assert.ok(zip.getEntry("book/fonts/DigitalKhattV1.otf"));
  assert.match(chapter, /epub:type="noteref"[^>]*href="#entry-1-en-fn-1">7</);
  assert.match(chapter, /epub:type="footnote"[^>]*id="entry-1-ar-fn-1"/);
  assert.match(chapter, /role="doc-backlink"[^>]*href="#entry-1-en-fn-1-ref-3"/);
  assert.doesNotMatch(chapter, /\[\^7\]/);
  assert.match(zip.readAsText("book/details.xhtml"), /Fixture description/);
  assert.match(zip.readAsText("book/details.xhtml"), /Hadith\/Quran Unlocked/);
  assert.match(zip.readAsText("book/nav.xhtml"), /data-items="entry-1"/);
  assert.match(chapter, /href="https?:[^"]+\/test-book:1a"/);
  assert.equal((await get("epub")).inode, epub.inode);
  assert.equal(source.scans, 1);
  // Another report in a source collection changed. Keep both existing files.
  source.revision++;
  assert.equal((await get("json")).inode, json.inode);
  assert.equal((await get("epub")).inode, epub.inode);
  records[0].body_en = "Edited";
  source.revision++;
  const changed = await get("epub");
  assert.notEqual(changed.digest, epub.digest);
  assert.match(new AdmZip(changed.data).readAsText("book/1.xhtml"), /Edited/);
  records.push({...records[0], id:2, num:"2"});
  owner.revision = "2";
  assert.equal(JSON.parse((await get("json")).data.toString()).entries.length, 2);
  records.shift();
  owner.revision = "3";
  assert.deepEqual(JSON.parse((await get("json")).data.toString()).entries.map((r:{id:number}) => r.id), [2]);
});

test("adding tashkīl to a book title refreshes JSON even when entries are unchanged", async t => {
  const {owner, get} = await fixture(t, "hadith", [{id:1, num:"1", body:"سلام"}]);
  Object.assign(owner, {name:"حصن المسلم"});
  const original = await get("json");
  const name = "حِصْنُ الْمُسْلِمِ";
  Object.assign(owner, {name, revision:"2"});
  const updated = await get("json");
  assert.equal(JSON.parse(updated.data.toString()).book.name, name);
  assert.notEqual(updated.digest, original.digest);
  assert.equal((await get("json")).inode, updated.inode);
});

test("one chapter can span XHTML files, with each section linked once and the original page order intact", async t => {
  const {source, owner, epub, get} = await fixture(t, "hadith", [
    {id:6, h1:"0.01", h2:"1.00", body_en:"Long chapter. ".repeat(9500)},
    {id:7, h1:"0.01", h2:"1.00", h3:"1.50", body_en:"Subsection"},
    {id:8, h1:"0.01", h2:"1.00", h3:"1.50", body_en:"More"},
    {id:9, h1:"0.01", h2:"2.00", body_en:"Section two"},
  ]);
  source.headings = [
    {level:1, h1:"0.01", title_en:"A chapter"},
    {level:2, h1:"0.01", h2:1, title_en:"First & foremost"},
    {level:3, h1:"0.01", h2:1, h3:"1.50", title:"عنوان"},
    {level:2, h1:"0.01", h2:2, title_en:"Section"},
    {level:2, h1:"0.01", h2:3, title_en:"No entries"},
  ];
  const {nav, zip, digest} = await epub();
  const json = await get("json");
  assert.deepEqual(nav("nav a").map((_,a) => nav(a).text()).get(),
    ["Book details", "A chapter", "First & foremost", "عنوان", "Section 2"]);
  assert.equal(nav("nav > ol > li > ol > li > a").first().attr("href"), "1.xhtml#entry-6");
  assert.equal(nav("nav > ol > li > ol > li > ol > li > a").attr("href"), "2.xhtml#entry-7");
  assert.equal(nav("a[data-chapter] [data-file='2.xhtml']").attr("data-items"), "entry-7 entry-8 entry-9");
  assert.equal(nav("a[data-level='2']").last().attr("href"), "2.xhtml#entry-9");
  assert.equal(load(zip.readAsText("book/content.opf"), {xmlMode:true})("spine itemref").length, 3);
  owner.revision = "2";
  source.headings[1].title_en = "Revised section";
  const revised = await epub();
  assert.notEqual(revised.digest, digest, "heading-only edits refresh the EPUB");
  assert.equal(revised.nav("[data-level='2']").first().text(), "Revised section");
  assert.equal((await get("json")).inode, json.inode);
});

canonicalTest("index headings share the canonical coordinates and use distinct source anchors", async t => {
  const {epub} = await fixture(t, "hadith", [
    {topic:"belief", sourceId:815, body_en:"First"},
    {topic:"hypocrisy", sourceId:456, body_en:"Second"},
  ], "index");
  const {nav} = await epub();
  assert.equal(nav("a[data-chapter]").attr("data-items"), "entry-815 entry-456");
  assert.equal(nav("[data-level='2']").text(), "Faith and its branches");
  assert.equal(nav("[data-level='3']").text(), "Disbelief and hypocrisy");
});

test("translation EPUBs use the edition's basmalah and keep the Quran source out of JSON", async t => {
  const entries = [[1,0],[1,1],[2,1],[9,1],[15,43]].map(([surah,ayah], i) =>
    ({id:i+1, surah, ayahFrom:ayah, ayahTo:ayah, text_en:"Example"}));
  const {source, get, epub} = await fixture(t, "trans", entries, "en-khattab");
  source.headings = [{h1:"2.00",title_en:"al-Baqarah"}];
  source.verses = entries.map(r => ({num:r.surah+":"+r.ayahFrom, body:"نص"}));
  const json = await get("json");
  assert.equal(source.quranReads, 0);
  const first = await epub();
  assert.equal(first.nav('[data-chapter="2"]').text(), "al-Baqarah");
  assert.match(first.chapter(2)(".epub-opening").text(), /﷽/);
  assert.match(first.chapter(2)(".epub-opening").text(), /Translation opening/);
  assert.doesNotMatch(first.chapter(2)(".epub-opening").text(), /\[\^1\]/);
  for (const chapter of [1,3]) assert.doesNotMatch(first.chapter(chapter)("article").text(), /﷽|Translation opening/);
  assert.doesNotMatch(first.chapter()("#entry-1").text(), /۝/);
  assert.match(first.chapter(2)(".epub-source").text(), /نص.*۝١/);
  assert.equal(first.chapter(4)("h2 a").attr("href"), "https://quran.islamunlocked.com/quran/en-khattab/quran:15:43");
  assert.equal((await get("epub")).inode, first.inode);
  assert.equal(source.quranReads, 1);
  source.revision++;
  source.verses[2].body = "جديد";
  const changed = await epub();
  assert.notEqual(changed.digest, first.digest);
  assert.match(changed.chapter(2)(".epub-source").text(), /جديد/);
  assert.equal((await get("json")).inode, json.inode);
  assert.equal(source.scans, 1);
});

test("translation EPUBs follow Quran passages while retaining ayah anchors, translations and footnotes", async t => {
  const entries = [
    {id:1,surah:1,ayahFrom:0,ayahTo:0,text_en:"Invocation"},
    {id:2,surah:1,ayahFrom:1,ayahTo:1,text_en:"First[^1].",footnotes_en:"[^1]: First note."},
    {id:3,surah:1,ayahFrom:2,ayahTo:2,text_en:"*Second*[^1] and again[^1].",footnotes_en:"[^1]: Second note."},
    {id:4,surah:2,ayahFrom:1,ayahTo:1,text_en:"Opening",text_ur:"ایک"},
    {id:5,surah:2,ayahFrom:2,ayahTo:3,text_en:"Combined",text_ur:"دو"},
    {id:6,surah:2,ayahFrom:4,ayahTo:4,text_en:"New passage."},
  ];
  const {source, epub} = await fixture(t, "trans", entries, "en-khattab");
  source.verses = ["1:0","1:1","1:2","2:1","2:2","2:3","2:4"].map(num => ({num,body:"نص"}));
  source.passages = [
    {h1:"1.00",h2:"1.00",start:"1:0",end:"1:2",title_en:"A & B"},
    {h1:"2.00",h2:"1.00",start:"2:1",end:"2:3",title_en:"First section"},
    {h1:"2.00",h2:"2.00",start:"2:4",end:"2:4",title_en:"Another section"},
  ];
  const {nav, chapter} = await epub();
  const $ = chapter();
  const origin = "https://quran.islamunlocked.com/quran/en-khattab/";
  assert.equal(nav('[data-chapter="1"]').attr("data-items"), "entry-1 entry-2 entry-3");
  assert.equal(nav('[data-chapter="1"]').attr("data-passages"), "entry-1");
  assert.equal($("article").length, 1);
  assert.equal($("article").attr("data-ref"), "1:1–2");
  assert.equal($("h2 a").attr("href"), origin+"1/1");
  assert.equal($(".epub-opening").length, 1);
  assert.equal($("h3.epub-passage-title").text(), "A & B");
  assert.equal($(".epub-source").length, 1);
  assert.equal($(".epub-source .quran-ayah").length, 3);
  assert.equal($(".epub-source .epub-invocation").length, 1);
  assert.doesNotMatch($(".epub-source .epub-invocation").text(), /۝/);
  assert.equal($(".epub-commentary p").length, 2);
  assert.match($("#entry-1").parent().text(), /Invocation/);
  assert.equal($("#entry-2").attr("href"), origin+"quran:1:1");
  assert.equal($("#entry-3").attr("href"), origin+"quran:1:2");
  assert.equal($(".epub-commentary p").last().find("a.epub-verse").length, 2);
  assert.equal($(".epub-commentary em").text(), "Second");
  assert.equal($(".epub-commentary aside").length, 0);
  assert.equal($(".epub-commentary ~ aside").length, 2);
  assert.equal($('[role="doc-noteref"]').text(), "122");
  assert.equal($("aside > sup").text(), "12");
  assert.match($("#entry-2-en-fn-1").text(), /First note/);
  assert.match($("#entry-3-en-fn-1").text(), /Second note/);
  assert.equal($("#entry-3-en-fn-1 a").last().attr("href"), "#entry-3-en-fn-1-ref-2");

  const next = chapter(2);
  assert.equal(nav('[data-chapter="2"]').attr("data-items"), "entry-4 entry-5 entry-6");
  assert.equal(nav('[data-chapter="2"]').attr("data-passages"), "entry-4 entry-6");
  assert.equal(next("article").length, 2);
  assert.equal(next(".epub-opening").length, 1);
  assert.equal(next("article").first().attr("data-ref"), "2:1–3");
  assert.equal(next("h2 a").last().attr("href"), origin+"2/2");
  assert.equal(next('[id="entry-5"]').length, 1);
  assert.equal(next("#entry-5").text(), "2–3");
  assert.match(next('[lang="ur"] .epub-commentary').text(), /ایک.*دو/);
});

test("Quran subsections pair Arabic and translation under each title while keeping the parent and all anchors", async t => {
  const entries = Array.from({length:8}, (_, n) => ({
    id:n + 1, surah:1, ayahFrom:n, ayahTo:n, text_en:n ? "Verse " + n : "Invocation",
    ...([2,7].includes(n) ? {text_en:"Verse " + n + "[^1]", footnotes_en:"[^1]: Note on " + n} : {}),
  }));
  const {source, get, epub} = await fixture(t, "trans", entries, "en-khattab");
  source.verses = entries.map(r => ({num:"1:" + r.ayahFrom, body:"نص"}));
  const parent = {h1:"1.00", h2:"1.00", level:2, start:"1:0", end:"1:7", title_en:"The straight path"};
  source.passages = [
    parent,
    {...parent, level:3, h3:"1.00", end:"1:5", title_en:"Praise & worship"},
    {...parent, level:3, h3:"2.00", start:"1:6", title_en:"Prayer for guidance"},
  ];
  const json = await get("json");
  const {chapter, nav, digest} = await epub();
  const $ = chapter();
  assert.equal(nav('[data-chapter="1"]').attr("data-passages"), "entry-1");
  assert.equal(nav('[data-chapter="1"]').attr("data-items"), entries.map(e => "entry-" + e.id).join(" "));
  assert.equal(nav("[data-number='1']").attr("href"), "1.xhtml");
  assert.equal(nav("[data-level='2']").text(), parent.title_en);
  assert.equal(nav("[data-level='2']").attr("data-range"), "1:1–7");
  assert.deepEqual(nav("[data-level='3']").map((_,a) => nav(a).text()).get(), ["Praise & worship", "Prayer for guidance"]);
  assert.equal(nav("[data-level='3']").first().attr("data-range"), "1:1–5");
  assert.equal(nav("[data-level='3']").last().attr("href"), "1.xhtml#entry-7");
  assert.equal($("article").length, 1);
  assert.equal($("article").attr("data-ref"), "1:1–7");
  assert.equal($(".epub-opening").length, 1);
  assert.equal($("h3.epub-passage-title").text(), parent.title_en);
  assert.equal($("article > .epub-source, article > .epub-commentary").length, 0);
  const groups = $("article > section.epub-subpassage");
  assert.equal(groups.length, 2);
  const origin = "https://quran.islamunlocked.com/quran/en-khattab/1/1";
  assert.equal($("h2 a").attr("href"), origin);
  assert.equal(groups.first().find("h4").text(), "1:1–5 Praise & worship");
  assert.equal(groups.last().find("h4").text(), "1:6–7 Prayer for guidance");
  assert.equal(groups.first().find("h4 a").attr("href"), origin + "/1");
  assert.equal(groups.last().find("h4 a").attr("href"), origin + "/2");
  assert.equal(groups.first().find(".epub-invocation").length, 1);
  assert.equal(groups.first().find(".epub-source .quran-ayah").length, 6);
  assert.equal(groups.last().find(".epub-source .quran-ayah").length, 2);
  assert.equal(groups.first().find(".epub-verse").text(), "12345");
  assert.equal(groups.last().find(".epub-verse").text(), "67");
  assert.match(groups.first().find("aside").text(), /^1Note on 2/);
  assert.match(groups.last().find("aside").text(), /^2Note on 7/);
  assert.equal($('[role="doc-noteref"]').text(), "12");
  assert.equal($("#entry-8-en-fn-1-ref-1").attr("href"), "#entry-8-en-fn-1");
  for (const e of entries) assert.equal($('[id="entry-' + e.id + '"]').length, 1);
  source.passages[2].title_en = "Revised prayer";
  source.revision++;
  const revised = await epub();
  assert.notEqual(revised.digest, digest);
  assert.equal(revised.chapter()("h4").last().text(), "1:6–7 Revised prayer");
  assert.equal(revised.nav("[data-level='3']").last().text(), "Revised prayer");
  assert.equal((await get("json")).inode, json.inode);
  assert.equal(source.scans, 1);
});

test("incomplete, overlapping and boundary-spanning subsections keep all rows together once", async t => {
  const entries = [[1,1],[2,3],[4,4],[5,5],[6,6],[7,7]].map(([ayahFrom, ayahTo], i) =>
    ({id:i+1, surah:2, ayahFrom, ayahTo, text_en:"Translation " + i}));
  const {source, epub} = await fixture(t, "trans", entries);
  source.verses = Array.from({length:7}, (_, i) => ({num:"2:" + (i+1), body:"نص"}));
  const heading = (h2:number, h3:number | null, start:number, end:number) => ({
    h1:2, h2, h3, level:h3 ? 3 : 2, start:"2:" + start, end:"2:" + end, title_en:"Title",
  });
  source.passages = [
    heading(1,null,1,3), heading(1,1,1,2), heading(1,2,3,3),
    heading(2,null,4,5), heading(2,1,4,4),
    heading(3,null,6,7), heading(3,1,6,6), heading(3,2,6,7),
  ];
  const {chapter, nav} = await epub();
  assert.equal(nav("[data-level='3']").length, 0, "only include the subpassages actually rendered");
  const $ = chapter();
  assert.equal($("article").length, 3);
  assert.equal($(".epub-subpassage").length, 0);
  assert.equal($(".epub-source .quran-ayah").length, 7);
  assert.equal($(".epub-verse").length, entries.length);
  assert.equal($(".epub-verse").text(), "12–34567");
});

test("tafsir EPUBs quote the full range once per passage and publish references on the Quran host", async t => {
  const {source, epub} = await fixture(t, "tafsir", [
    {id:1,surah:73,ayahFrom:1,ayahTo:19,text:"تفسير",text_ur:"اردو"},
    {id:2,surah:73,ayahFrom:1,ayahTo:1,text_en:"Second"},
    {id:3,surah:73,ayahFrom:19,ayahTo:20,text_en:"Missing last source verse"},
  ], "iji");
  source.verses = Array.from({length:19}, (_,i) => ({num:"73:"+(i+1), body:"نص"}));
  source.passages = [
    {h1:73, h2:1, level:2, start:"73:1", end:"73:19", title_en:"First"},
    {h1:73, h2:1, h3:1, level:3, start:"73:6", end:"73:10", title_en:"Middle"},
    {h1:73, h2:2, level:2, start:"73:20", end:"73:20", title_en:"Second"},
  ];
  const {chapter, nav} = await epub();
  assert.equal(nav("[data-level='3']").attr("href"), "1.xhtml#entry-1");
  assert.equal(nav("[data-level='3']").attr("data-range"), "73:6–10");
  assert.equal(nav("[data-level='2']").last().attr("href"), "1.xhtml#entry-3");
  const $ = chapter();
  assert.equal($("article").length, 3, "commentary entries keep their own boundaries");
  assert.equal(source.introductionReads, 1);
  assert.equal(source.basmalahReads, 0);
  assert.equal($(".epub-opening").length, 1);
  assert.equal($("#entry-1 h2 a").attr("href"), "https://quran.islamunlocked.com/quran/tafsir/iji/quran:73:1-19");
  assert.equal($("#entry-1 .epub-source").text().split("۝").length-1, 19);
  assert.match($("#entry-1 .epub-source").text(), /۝١٩/);
  assert.equal($("#entry-3 .epub-source").length, 0, "do not present partial ranges as complete");
  assert.match($("#entry-3 .epub-commentary").text(), /Missing last source verse/);
  assert.match($('[lang="ur"][dir="rtl"] .epub-commentary').text(), /اردو/);
});

test("descending tafsir exports keep a book introduction separate from the first lesson", async t => {
  const entries = [[114,1],[114,2],[113,1]].map(([surah,ayah], i) =>
    ({id:i+1, surah, ayahFrom:ayah, ayahTo:ayah, text_en:"Lesson " + (i+1)}));
  const {source, owner, get, epub} = await fixture(t, "tafsir", entries, "en-easy-tajwid");
  owner.surah_dir = 1;
  const article = {id:1, h2:"1.00", title_en:"Introduction", title:"المقدمة", intro:null,
    intro_en:"﷽\n\n# A Different Approach to Learning Tajwīd\n\nAn opening paragraph."};
  source.introductions = [article, {id:2, intro_en:"  "}];
  source.headings = [{h1:"114.00",title_en:"al-Nās"}, {h1:"113.00",title_en:"al-Falaq"}];
  source.verses = entries.map(r => ({num:r.surah+":"+r.ayahFrom, body:"نص"}));
  const json = await get("json");
  const data = JSON.parse(json.data.toString());
  assert.match(source.entriesSql, /ORDER BY surah DESC,ayahFrom,passageNum,id/);
  assert.deepEqual(data.introductions, [{...article, h1:0, h2:1, level:2, sourceH2:"1.00", href:"/quran/tafsir/easy-tajwid/introduction/1"}]);
  assert.deepEqual(data.introductionChapter.sections, [article.id]);
  assert.deepEqual(data.entries, entries);
  assert.equal(data.book.introductions, undefined);
  const first = await epub();
  assert.deepEqual(first.nav("nav a").map((_, a) => first.nav(a).text()).get(),
    ["Book details", "Introduction", "1. Introduction", "al-Nās", "al-Falaq"]);
  assert.equal(first.nav('[data-chapter="114"]').attr("data-items"), "entry-1 entry-2");
  assert.match(first.zip.readAsText("book/details.xhtml"), /<dt>Entries<\/dt><dd>3<\/dd>/);
  const intro = first.chapter();
  assert.equal(intro("#intro-1 h2 a").attr("href"), "https://quran.islamunlocked.com/quran/tafsir/easy-tajwid/introduction/1");
  assert.equal(intro(".epub-body h1").text(), "A Different Approach to Learning Tajwīd");
  assert.equal(intro(".epub-opening, .epub-source").length, 0);
  assert.equal(first.chapter(2)("#entry-1").attr("data-ref"), "114:1");
  assert.match(first.chapter(2)(".epub-opening").text(), /114\. al-Nās/);
  assert.doesNotMatch(first.chapter(2)("article").text(), /opening paragraph/);
  assert.equal((await get("epub")).inode, first.inode);
  assert.equal((await get("json")).inode, json.inode);
  assert.equal(source.introductionReads, 2, "only cold builds read the article");
  article.intro_en += "\n\nRevised introduction.";
  owner.revision = "2";
  const revised = await epub();
  assert.notEqual(revised.digest, first.digest);
  assert.notEqual((await get("json")).digest, json.digest);
  assert.match(revised.chapter()(".epub-body").text(), /Revised introduction/);
});

test("virtual sharh follows the collection's headings but links and quotes the original reports", async t => {
  const shared = {kind:"hadith", sourceBookId:2, sourceAlias:"muslim", parentId:11, num:"10a",
    virtualBookId:8, h1:"1.00", text:"شرح"};
  const {source, get, epub} = await fixture(t, "sharh", [
    {...shared, id:33, virtualId:901, virtualNumber:"1", h2:"1.00", page_num:56},
    {...shared, id:17, virtualId:902, virtualNumber:"2", h2:"2.00", page_num:58},
  ], "sharh-hisn");
  source.introductions = [{id:75, h2:1, title_en:"Preface", intro:"المقدمة"}];
  source.headings = [
    {bookId:8, level:1, h1:1, title_en:"Waking and dressing"},
    {bookId:8, level:2, h1:1, h2:1, title_en:"Waking up"},
    {bookId:8, level:2, h1:1, h2:2, title_en:"Getting dressed"},
  ];
  source.parents = [{id:11,bookId:2,name_en:"Sahih Muslim",body:"حديث"}];
  const json = await get("json");
  assert.match(source.entriesSql, /hdith_virtual_sharh_links/);
  assert.match(source.entriesSql, /v\.hadithId=e\.parentId/);
  assert.match(source.entriesSql, /ORDER BY src\.ordinal,src\.id,t\.h1/);
  const href = "/sharh/sharh-hisn/muslim:10a";
  const entries = JSON.parse(json.data.toString()).entries;
  assert.deepEqual(entries.map((r: Row) => [r.id,r.virtualNumber,r.href]), [[33,"1",href],[17,"2",href]]);
  const first = await epub();
  assert.deepEqual(source.headingBooks, [8]);
  assert.deepEqual(first.nav("nav a").map((_, el) => first.nav(el).text()).get(),
    ["Book details", "Introduction", "1. Preface", "Waking and dressing", "Waking up", "Getting dressed"]);
  const $ = first.chapter(2);
  assert.equal($("#hadith-33").attr("data-page"), "56");
  assert.equal($("#hadith-33 h2 a").attr("href"), "https://hadithunlocked.com" + href);
  assert.equal($('[data-parent="Sahih Muslim"] .epub-source').length, 2);
  source.revisions.set(8, 2);
  source.headings[1].title_en = "Updated heading";
  const changed = await epub();
  assert.notEqual(changed.digest, first.digest);
  assert.match(changed.nav("nav").text(), /Updated heading/);
  assert.equal((await get("json")).inode, json.inode);
});

test("sharh quotes only linked parents, batches lookups and tracks changes to the quoted text", async t => {
  const shared = {sourceBookId:2, sourceAlias:"muslim", h1:"1.00", h2:1, parentId:11, text:"شرح", text_en:"Explanation"};
  const {source, get, epub} = await fixture(t, "sharh", [
    {...shared,kind:"heading",id:1},
    {...shared,kind:"hadith",id:1,num:"10a",page_num:30,text:null},
    {...shared,kind:"hadith",id:2,num:"11",parentId:12,h3:1},
    {...shared,kind:"hadith",id:3,num:"12",parentId:13},
  ]);
  source.headings = [
    {bookId:2, h1:"1.00", title_en:"Faith"},
    {bookId:2, h1:"1.00", h2:1, level:2, id:11, title_en:"Section heading"},
    {bookId:2, h1:"1.00", h2:1, h3:1, level:3, id:12, title_en:"Subsection"},
  ];
  source.parents = [
    {id:11,bookId:2,name_en:"Sahih Muslim",body_en:"Report[^1]",footnote_en:"[^1]: Note",body:"حديث"},
    {id:12,bookId:2,name_en:"Sahih Muslim",body_en:"Next"},
    {id:13,bookId:8,name_en:"Other book",body_en:"Wrong report"},
  ];
  const first = await epub();
  const json = await get("json");
  const $ = first.chapter();
  assert.equal(first.nav('[data-chapter="2:1"]').text(), "Faith");
  assert.equal(first.nav("[data-level='2']").attr("href"), "1.xhtml#heading-1");
  assert.equal(first.nav("[data-level='3']").attr("href"), "1.xhtml#hadith-2");
  assert.equal($("#heading-1 .epub-source").length, 0);
  assert.equal($("#heading-1 h2 a").attr("href"), "https://hadithunlocked.com/sharh/test-book/heading/1");
  assert.equal($("#hadith-1 h2 a").attr("href"), "https://hadithunlocked.com/sharh/test-book/muslim:10a");
  assert.equal($("#hadith-1").attr("data-page"), "30");
  assert.equal($("#hadith-1").attr("data-parent"), "Sahih Muslim");
  assert.match($("#hadith-1 .epub-source").text(), /حديث/);
  assert.match($("#hadith-1 .epub-source").text(), /Report/);
  assert.match($("#hadith-1 aside").text(), /Note/);
  assert.match($("#hadith-2 .epub-source").text(), /Next/);
  assert.equal($("#hadith-3 .epub-source").length, 0, "never borrow a report from another collection");
  assert.match($("#hadith-1 .epub-commentary").text(), /Explanation/);
  assert.doesNotMatch(json.data.toString(), /Report/);
  assert.equal((await get("epub")).inode, first.inode);
  assert.equal(source.parentReads, 1);
  source.revision++;
  source.parents[0].body_en = "Corrected";
  assert.equal((await get("json")).inode, json.inode);
  const changed = await epub();
  assert.notEqual(changed.digest, first.digest);
  assert.match(changed.chapter()("#hadith-1 .epub-source").text(), /Corrected/);
});

test("history EPUBs retain the narrative structure and both languages", async t => {
  const {epub, source} = await fixture(t, "sirah", [{id:1,num:"1",h1:"1.00",h2:2,h3:3,title_en:"Chapter",part_en:"Part",
    body_en:"First paragraph.\n\nSecond paragraph.",body:"نص"}], "history");
  source.headings = [
    {level:2, h1:1, h2:2, title_en:"Part"},
    {level:3, h1:1, h2:2, h3:3, title_en:"Opening"},
  ];
  const {chapter, nav} = await epub();
  assert.equal(nav("[data-level='3']").text(), "Opening");
  const $ = chapter();
  assert.match($(".epub-title").text(), /Chapter/);
  assert.match($(".epub-part").text(), /Part/);
  assert.equal($('[lang="en"] .epub-body p').length, 2);
  assert.match($('[lang="ar"] .epub-body').text(), /نص/);
});

canonicalTest("index JSON and EPUB retain distinct fourth-level leaves", async t => {
  const {get, epub} = await fixture(t, "hadith", [
    {topic:"straightening-rows", sourceId:28316, body_en:"First"},
    {topic:"row-gaps", sourceId:134081, body_en:"Second"},
  ], "index");
  const entries = JSON.parse((await get("json")).data.toString()).entries;
  assert.deepEqual(entries.map((row: {h4:number}) => row.h4), [1, 2]);
  const {nav} = await epub();
  const leaves = nav("[data-level='4']");
  assert.equal(leaves.eq(0).text(), "Straightening the rows");
  assert.equal(leaves.eq(1).text(), "Closing gaps in the rows");
  assert.notEqual(leaves.eq(0).attr("href"), leaves.eq(1).attr("href"));
});
