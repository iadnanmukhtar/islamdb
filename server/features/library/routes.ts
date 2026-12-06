import { pipeline } from "node:stream/promises";
import { bookDownload, epubEdition } from "./bookDownloads.js";
import sunnahReminder from "./services/SunnahReminder.js";
import utils from "../reader/services/Utils.js";
import { cachedReader } from "../../http/readerCache.js";
import { Router } from "express";
import { HttpError } from "../../db.js";
import { initialize } from "../study/studyGateway.js";
import { sendPublic } from "../../http/sendPublic.js";
import { bookCatalog } from "./bookCatalog.js";
import { bookReminder, libraryHome, randomReading } from "./libraryHome.js";

export const libraryRoutes = Router();

libraryRoutes.get("/books/:alias/download.:format", async (req, res) => {
  const { alias, format } = req.params;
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
  sendPublic(res, await cachedReader(["book-catalog", req.params.collection], () => bookCatalog(req.params.collection)), true);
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
      alias: reminder.alias, bookName: reminder.bookName, num: reminder.num,
      day: reminder.day, id: reminder.id, more: reminder.more,
      arabic: format(reminder.body),
      english: format(reminder.body_en),
    },
  );
});
