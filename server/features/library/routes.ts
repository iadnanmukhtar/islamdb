import { canonicalHadithEnabled } from "../../../scripts/config.js";
import { pipeline } from "node:stream/promises";
import { bookDownload, epubEdition } from "./bookDownloads.js";
import sunnahReminder from "./services/SunnahReminder.js";
import utils from "../reader/services/Utils.js";
import { cachedReader } from "../../http/readerCache.js";
import { Router } from "express";
import { HttpError, pageOf } from "../../db.js";
import { initialize } from "../study/studyGateway.js";
import { sendPublic } from "../../http/sendPublic.js";
import { bookCatalog } from "./bookCatalog.js";
import { bookReminder, libraryHome, randomReading } from "./libraryHome.js";

import { selectCanonicalHeadings, canonicalReaderHeadings, canonicalChapter, canonicalOutline, canonicalEntries, canonicalHeadings, canonicalSources, canonicalTopics } from "./canonicalHadithToc.js";

export const libraryRoutes = Router();

libraryRoutes.use(["/hadith-toc", "/books/:alias/canonical-toc"], (_req, _res, next) =>
  next(canonicalHadithEnabled ? undefined : new HttpError(404, "Resource not found")));
libraryRoutes.get("/hadith-toc", (_req, res) => res.json({ topics: canonicalTopics, sources: canonicalSources }));
libraryRoutes.get("/books/:alias/canonical-toc/reader-outline{/:chapter}", async (req,res) => {
  const {alias,chapter} = req.params;
  const headings = await canonicalReaderHeadings(alias);
  res.json({items: selectCanonicalHeadings(headings, chapter)});
});
libraryRoutes.get("/books/:alias/canonical-toc/outline", async (req, res) =>
  res.json(await canonicalOutline(req.params.alias)));
libraryRoutes.get("/books/:alias/canonical-toc/topic/:topic", async (req, res) =>
  res.json(await canonicalChapter(req.params.alias,req.params.topic,pageOf(req.query))));
libraryRoutes.get("/books/:alias/canonical-toc/headings", async (req, res) =>
  res.json(await canonicalHeadings(req.params.alias)));
libraryRoutes.get("/books/:alias/canonical-toc", async (req, res) =>
  res.json(await canonicalEntries(req.params.alias)));

libraryRoutes.get("/books/:alias/download.:format", async (req, res) => {
  const { alias, format } = req.params;
  if (!canonicalHadithEnabled && alias.toLowerCase() === "index") throw new HttpError(404, "Book not found");
  if (format !== "epub" && format !== "json") throw new HttpError(404, "Unknown book format");
  const { file, digest, name } = await bookDownload(alias, format);
  try {
    res.attachment(name).type(format === "json" ? "application/json" : "application/epub+zip")
      .set("Cache-Control", "public, no-cache").set("ETag", 'W/"' + digest + '-' + (format === 'epub' ? epubEdition : format) + '"');
    if (req.fresh) return res.status(304).end();
    res.set("Content-Length", String((await file.stat()).size));
    if (req.method === "HEAD") return res.end();
    await pipeline(file.createReadStream({autoClose:false}), res);
  } finally { await file.close(); }
});

libraryRoutes.get("/catalog/:collection", async (req, res) => {
  if (!["hadith", "history", "sharh", "tafsir", "translation", "mushaf"].includes(req.params.collection))
    throw new HttpError(404, "Unknown collection");
  sendPublic(res, await cachedReader(["book-catalog", req.params.collection, ...(req.params.collection === "hadith" && !canonicalHadithEnabled ? ["original-only"] : [])], () => bookCatalog(req.params.collection)), true);
});
libraryRoutes.get("/library/:area", async (req, res) => {
  if (!["hadith", "quran"].includes(req.params.area))
    throw new HttpError(404, "Unknown library");
  res.json(await libraryHome(req.params.area === "quran"));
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
  const format = utils.heroReadingText;
  res.json(
    {
      alias: reminder.alias, bookName: reminder.bookName, name: reminder.name, name_en: reminder.name_en, num: reminder.num,
      day: reminder.day, id: reminder.id, more: reminder.more,
      canonicalPath: reminder.canonicalPath,
      arabic: format(reminder.body),
      english: format(reminder.body_en),
    },
  );
});
