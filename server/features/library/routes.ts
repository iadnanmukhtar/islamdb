import { irabRevision } from "../quran/irab.js";
import { restrictedTranslation } from "../../../shared/quran-translation.js";
import { dictionaryRevision } from "../../../shared/dictionary-key.js";
import { canonicalTocRevision } from "../../../shared/hadith-toc/revision.js";
import { sendPublic, setReaderPolicy } from "../../http/sendPublic.js";
import { pipeline } from "node:stream/promises";
import { bookDownload } from "./bookDownloads.js";
import sunnahReminder from "./services/SunnahReminder.js";
import { cachedReader, sendCachedReader } from "../../http/readerCache.js";
import { Router } from "express";
import { exportableBook } from "./bookExportData.js";
import { HttpError, pageOf, required, rows } from "../../db.js";
import { initialize } from "../study/studyGateway.js";
import { bookCatalog } from "./bookCatalog.js";
import { bookCover } from "./bookCover.js";
import { bookReminder, libraryShelves, latestHomeArticles, randomReading } from "./libraryHome.js";

import { selectCanonicalHeadings, canonicalReaderHeadings, canonicalChapter, canonicalOutlineKey, canonicalOutline, canonicalEntries, canonicalHeadings, canonicalSources, canonicalTopics } from "./canonicalHadithToc.js";

export const libraryRoutes = Router();
const translationShelfRevision = "default-translation-v2";

libraryRoutes.get("/hadith-toc", (_req, res) => sendCachedReader(res, ["hadith-toc"], async () => ({ topics: canonicalTopics, sources: canonicalSources }), canonicalTocRevision));
libraryRoutes.get("/books/:alias/canonical-toc/reader-outline{/:chapter}", async (req,res) => {
  const {alias,chapter} = req.params;
  await sendCachedReader(res, ["canonical-reader-outline", alias, chapter], async () => ({items: selectCanonicalHeadings(await canonicalReaderHeadings(alias), chapter)}), canonicalTocRevision);
});
libraryRoutes.get("/books/:alias/canonical-toc/outline", async (req, res) =>
  sendCachedReader(res, canonicalOutlineKey(req.params.alias), () => canonicalOutline(req.params.alias), canonicalTocRevision));
libraryRoutes.get("/books/:alias/canonical-toc/topic/:topic", async (req, res) =>
  sendCachedReader(res, ["canonical-topic", req.params.alias, req.params.topic, pageOf(req.query)], () => canonicalChapter(req.params.alias,req.params.topic,pageOf(req.query)), canonicalTocRevision));
libraryRoutes.get("/books/:alias/canonical-toc/headings", async (req, res) =>
  sendCachedReader(res, ["canonical-headings", req.params.alias], () => canonicalHeadings(req.params.alias), canonicalTocRevision));
libraryRoutes.get("/books/:alias/canonical-toc", async (req, res) =>
  sendCachedReader(res, ["canonical-entries", req.params.alias], () => canonicalEntries(req.params.alias), canonicalTocRevision));

libraryRoutes.get("/books/:alias/cover.png", async (req, res) => {
  const png = await bookCover(req.params.alias);
  res.type("png").set("Cache-Control", "public, no-cache").send(png);
});

libraryRoutes.get("/books/:alias/formats", async (req, res) => {
  required((await rows(`SELECT id FROM books WHERE alias=? AND ${exportableBook} LIMIT 1`, [req.params.alias]))[0]);
  res.json({ formats: ["json", "epub"] });
});

libraryRoutes.get("/books/:alias/download.:format", async (req, res) => {
  const { alias, format } = req.params;
  if (format !== "epub" && format !== "json") throw new HttpError(404, "Unknown book format");
  const { file, digest, edition, name } = await bookDownload(alias, format);
  try {
    res.attachment(name).type(format === "json" ? "application/json" : "application/epub+zip")
      .set("Cache-Control", restrictedTranslation(alias) ? "private, no-store" : "public, no-cache").set("ETag", 'W/"' + digest + '-' + edition + '"');
    if (req.fresh) return res.status(304).end();
    res.set("Content-Length", String((await file.stat()).size));
    if (req.method === "HEAD") return res.end();
    await pipeline(file.createReadStream({autoClose:false}), res);
  } finally { await file.close(); }
});

libraryRoutes.get("/catalog/:collection", async (req, res) => {
  if (!["hadith", "history", "sharh", "tafsir", "translation", "mushaf"].includes(req.params.collection))
    throw new HttpError(404, "Unknown collection");
  await sendCachedReader(res, ["book-catalog", req.params.collection], () => bookCatalog(req.params.collection),
    req.params.collection === "mushaf" ? "recitation-editions-v4" :
    req.params.collection === "translation" ? translationShelfRevision : req.params.collection === "tafsir" ? dictionaryRevision + "-language-v2-" + irabRevision : undefined);
});
libraryRoutes.get("/library/shelves", (_req, res) =>
  sendCachedReader(res, ["library-home", "hadith"], () => libraryShelves(false)));
libraryRoutes.get("/library/articles", (_req, res) => sendCachedReader(res, ["latest-articles"], latestHomeArticles));
libraryRoutes.get("/library/:area", async (req, res) => {
  if (req.params.area === "quran")
    return sendCachedReader(res, ["library-home", "quran"], () => libraryShelves(true), translationShelfRevision);
  if (req.params.area !== "hadith") throw new HttpError(404, "Unknown library");
  const [shelves, articles] = await Promise.all([
    cachedReader(["library-home", "hadith"], () => libraryShelves(false)), cachedReader(["latest-articles"], latestHomeArticles).catch(() => ({articles: [], articlesUnavailable: true})),
  ]);
  res.json({ ...shelves, ...articles });
});
libraryRoutes.get("/library-reminder/:alias", async (req,res) =>
  res.set("Cache-Control","no-store").json(await bookReminder(req.params.alias)),
);
libraryRoutes.get("/library-reminder", async (_req, res) =>
  res.json(await randomReading()),
);
libraryRoutes.get("/sunnah", async (req, res) => {
  await initialize();
  const reminder = await sunnahReminder.get({
    day: req.query.day,
    id: req.query.id,
    another: req.query.another === "1",
  });
  res.set("Cache-Control", "no-store");
  if (!reminder) return res.sendStatus(204);
  if (req.query.another === "1" || req.query.id) res.json(reminder.payload);
  else {
    setReaderPolicy(res, "hadith.sunnah_of_the_day");
    sendPublic(res, reminder.payload);
  }
});
