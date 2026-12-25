import { defaultTranslationAlias } from "../../../shared/quran-translation.js";
import { sendCachedReader } from "../../http/readerCache.js";
import { helpGuides } from "../../../shared/help-guides.js";
import communitySitemap from "../community/services/CommunitySitemap.js";
import tafsirModule from "../quran/services/Tafsir.js";
import sharhModule from "../sharh/services/Sharh.js";
import { recentEntries } from "./recentEntries.js";
import { Router } from "express";
import { HttpError, rows, settings } from "../../db.js";
import { historyPageUrls } from "../hadith/historySequence.js";
import { initializeDomain } from "../study/studyGateway.js";
import { chapterRedirectId, headingPath } from "../hadith/hadithNavigation.js";
import { canonicalVirtualReport } from "../hadith/virtualReport.js";
import { authoredIntroduction } from "../search/sources.js";
import { bookPath, introductionPath, standaloneHistoryAlias } from "../../../shared/book-path.js";

type Work = Record<string, any>;
const blockSize = 25000;
const sources = {
  records: "hadiths",
  virtual: "hadiths_virtual",
  sections: "toc",
} as const;
type Source = keyof typeof sources;

function corpusFrom(source: Source) {
  // Sirah and History use the reading pages in the dedicated history sitemap.
  let filter = "";
  if (source === "sections") filter = ` AND r.level IN (1,2) AND r.count>0 AND (
    r.level=2 OR b.type='history' OR ${chapterRedirectId("sitemap")} IS NULL)`;
  if (source === "virtual") filter = " AND " + canonicalVirtualReport("r");
  return `FROM ${sources[source]} r JOIN books b ON b.id=r.bookId
    WHERE b.hidden=0 AND b.type IN ('hadith','history')${filter}`;
}

async function index(tafsirs: Work[], sharhs: Work[]) {
  const groups = await Promise.all((Object.keys(sources) as Source[]).map(async source => {
    const buckets = await rows(`SELECT DISTINCT r.id DIV ${blockSize} bucket ${corpusFrom(source)} ORDER BY bucket`);
    return buckets.map(row => source + "-" + row.bucket);
  }));
  const keys = ["1", "2", "articles", "history", ...groups.flat(),
    ...tafsirs.map(work => "tafsir-" + work.slug),
    ...sharhs.map(work => "sharh-" + work.alias)];
  return [...new Set(keys)].map(key => "/sitemap-" + encodeURIComponent(key) + ".txt").concat("/sitemap-updates.xml");
}

// Each catalogue already applies its own visibility and language rules.
// Use the public article sequence even when the source skips chapter-zero slots.
async function bookUrls(books: Work[]) {
  if (!books.length) return [];
  const ids = [...new Set(books.map(book => book.id))];
  const counts = await rows(`SELECT t.bookId,COUNT(*) total FROM toc t
    WHERE t.bookId IN (${ids.map(() => "?").join(",")}) AND ${authoredIntroduction} GROUP BY t.bookId`, ids);
  const articles = new Map(counts.map(row => [Number(row.bookId), Number(row.total)]));
  return books.flatMap(book => {
    const base = bookPath(book.type, book.alias);
    const count = articles.get(Number(book.id));
    if (!count) return [base];
    const chapter = base + "/introduction";
    return [base, chapter, ...Array.from({length: count}, (_, i) => introductionPath(base, i + 1))];
  });
}

async function paths(key: string, tafsirs: Work[], sharhs: Work[]) {
  if (key === "1") {
    const books = await rows("SELECT id,type,alias FROM books WHERE hidden=0 AND type IN ('hadith','sirah','history') ORDER BY id");
    return ["/", "/about", "/credits", "/help", ...Object.values(helpGuides).map(guide => guide.path), "/terms", "/html/privacy.html", "/community", "/blog/", "/mcp-server",
      ...["hadith","translation","tafsir","sharh","history","mushaf"].map(type => "/books?" + type),
      ...await bookUrls(books)];
  }
  if (key === "articles") return (await communitySitemap.entries()).map(entry => entry.path);
  if (key === "history") {
    const pages = await historyPageUrls();
    const passages = [...pages.keys()].filter(ref => ref.startsWith("/" + standaloneHistoryAlias + ":"));
    return [...pages.values(), ...passages];
  }
  const tafsir = tafsirModule;
  if (key === "2") {
    const [verses, sections, pages, quran] = await Promise.all([
      rows("SELECT h.num FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.alias='quran' ORDER BY h.ordinal,h.id"),
      rows("SELECT t.h1,t.h2 FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias='quran' AND t.level=2 AND t.h1>0 AND t.quran_subdivision IS NULL ORDER BY t.ordinal"),
      rows("SELECT DISTINCT page_number FROM quran_mushaf_pages ORDER BY page_number"),
      rows("SELECT id,type,alias FROM books WHERE alias='quran'"),
    ]);
    return [...await bookUrls(quran), "/quran/review",
      ...verses.flatMap(v => ["/quran/" + defaultTranslationAlias + "/quran:" + v.num, "/quran/translations/quran:" + v.num]),
      ...sections.map(h => "/quran/" + defaultTranslationAlias + "/" + Number(h.h1) + "/" + Number(h.h2)),
      ...pages.flatMap(p => ["/quran/page/" + p.page_number, "/quran/page/" + p.page_number + "?memorize"]),
      ...await bookUrls(tafsir.visibleTranslationsSync())];
  }
  const group = /^(records|virtual|sections)-(\d+)$/.exec(key);
  if (group) {
    const source = group[1] as Source;
    const start = Number(group[2]) * blockSize;
    if (!Number.isSafeInteger(start)) throw new HttpError(404, "Unknown sitemap");
    const section = source === "sections";
    const items = await rows(`SELECT b.alias,${section ? "r.level,r.h1,r.h2" : "r.num"}
      ${corpusFrom(source)} AND r.id>=? AND r.id<? ORDER BY r.id`, [start, start + blockSize]);
    if (!items.length) throw new HttpError(404, "Unknown sitemap");
    return items.map(r => section ? headingPath(r.alias, r) : "/" + encodeURIComponent(r.alias) + ":" + encodeURIComponent(r.num));
  }
  const work = tafsirs.find(b => "tafsir-" + b.slug === key);
  if (work) {
    const entries = await tafsir.publishedPassages(work);
    return [...await bookUrls([work]),
      ...entries.map((r: Work) => tafsir.passageUrl(work, r.surah, r.ayah, r.endAyah))];
  }
  const commentary = sharhs.find(b => "sharh-" + b.alias === key);
  if (commentary) {
    const sharh = sharhModule;
    const entries = await sharh.readerSequence(commentary);
    return [...await bookUrls([commentary]),
      ...entries.map((r: Work) => sharh.passageUrl(commentary, r.reference, r.kind))];
  }
  throw new HttpError(404, "Unknown sitemap");
}

export const sitemapRoutes = Router();
sitemapRoutes.get("/sitemaps/:key", initializeDomain, async (req, res) => {
  const key = String(req.params.key);
  const version = /^(?:history|updates)$/.test(key) ? "history-passages-v1-" + settings.search.itemsPerPage
    : key === "1" ? "public-pages-v3"
    : /^(?:2$|tafsir-|sharh-)/.test(key) ? "introduction-articles-v2"
    : /^(?:index$|sections-|records-|virtual-)/.test(key) ? "readable-entries-v2" : undefined;
  await sendCachedReader(res, ["sitemap", key], () => sitemap(key), version);
});

async function sitemap(key: string) {
  if (key === "updates") {
    const results = await Promise.all([false, true].map(recentEntries));
    const books = await rows("SELECT alias FROM books WHERE hidden=0 AND type IN ('hadith','sirah','history')");
    const visible = new Set(books.map(book => book.alias));
    const entries = results.flat().filter((r: Work) => {
      const record = /^\/([^/:]+):/.exec(r.url);
      return !record || record[1] === "quran" || visible.has(record[1]);
    }).map((r: Work) => ({
      path: r.url.replace(/^\/quran:/, "/quran/" + defaultTranslationAlias + "/quran:"), modified: r.modified,
    }));
    return {entries};
  }
  const tafsirs = tafsirModule.visibleTafsirsSync();
  const sharhs = await sharhModule.catalog();
  const urls = key === "index" ? await index(tafsirs, sharhs) : await paths(key, tafsirs, sharhs);
  return { paths: [...new Set(urls)] };
}
