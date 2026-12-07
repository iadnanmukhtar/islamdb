import { commentaryContents } from "./tafsirContents.js";
import tafsirModule from "./services/Tafsir.js";
import quranNavigationRail from "./services/QuranNavigationRail.js";
import { cachedReader } from "../../http/readerCache.js";
import { Router } from "express";
import { HttpError, integer, pageOf, rows } from "../../db.js";
import { initializeDomain } from "../study/studyGateway.js";
import { sendPublic } from "../../http/sendPublic.js";
import { mushaf, passage } from "./passages.js";
import { quranResource } from "./quran.js";

export const quranRoutes = Router();

quranRoutes.get("/reader/quran/translation-contents/:alias", async (req, res) => {
  const { alias } = req.params;
  sendPublic(res, await cachedReader(["translation-contents", alias], () => commentaryContents(alias, "trans")), true);
});

quranRoutes.get("/reader/quran/settings/:collection", initializeDomain, async (req, res) => {
  const tafsir = tafsirModule;
  const collection = req.params.collection;
  if (collection !== "translations" && collection !== "tafsirs")
    throw new HttpError(404, "Unknown Settings collection");
  const books = collection === "translations" ? await tafsir.visibleTranslations() : await tafsir.visibleTafsirs();
  const fields = ["alias", "slug", "lang", "languages", "shortName_en", "name_en", "name", "author_en", "author", "death", "published_year", "publisher", "ordinal", "size"];
  sendPublic(res, books.map((book: Record<string, unknown>) =>
    Object.fromEntries(fields.map(field => [field, book[field]]))));
});
quranRoutes.get("/reader/quran/drawer", initializeDomain, quranNavigationRail.data);
quranRoutes.get("/reader/quran/navigate", initializeDomain, quranNavigationRail.navigate);
quranRoutes.get("/reader/quran/page-data/:page", async (req, res) => {
  sendPublic(res, await mushaf(req.params.page), true);
});
quranRoutes.get("/reader/quran/page-batch/:pages", async (req, res) => {
  const pages = req.params.pages.split(",");
  if (pages.length > 5)
    throw new HttpError(400, "Request at most five pages at once");
  sendPublic(res, await Promise.all(pages.map(mushaf)), true);
});
quranRoutes.get("/reader/quran/audio/:surah/:ayah", async (req, res) => {
  const s = integer(req.params.surah, 1, 114),
    a = integer(req.params.ayah, 0, 286);
  sendPublic(
    res,
    await rows(
      `SELECT r.slug,r.reciter_name,t.audio_url,g.start_ms,g.end_ms FROM quran_recitation_segments g
    JOIN quran_recitations r ON r.id=g.recitation_id AND r.enabled=1 JOIN quran_recitation_tracks t ON t.recitation_id=r.id
    AND t.surah=g.surah WHERE g.surah=? AND g.ayah=? ORDER BY r.ordinal,r.id`,
      [s, a],
    ),
  );
});
// Public reading URLs resolve a requested ayah to its authored commentary entry.
// Printing needs every commentary entry overlapping the selected inclusive range.
quranRoutes.get("/reader/quran/tafsir/:alias/print/:surah/:from/:to", async (req, res) => {
  const { alias, surah, from, to } = req.params;
  if (![surah, from, to].every(value => /^\d+$/.test(value))) throw new HttpError(400, "Invalid Quran range");
  sendPublic(res, await passage(surah, from, to, pageOf(req.query), alias, "tafsir"), true);
});

quranRoutes.use("/reader/quran", async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD")
    throw new HttpError(405, "Read-only resource");
  if (/^\/(study-outline|study-words|page-outlines|page-for-ref|contents|navigation)(?:\/|$)/.test(req.path)) {
    // These resources consume only path arguments, but pageOf also validates pagination.
    pageOf(req.query);
    sendPublic(res, await cachedReader(["quran", req.path], () => quranResource(req)), true);
  } else {
    const editable = /^\/(ayah-study|introductions|relationships|study-index)(?:\/|$)/.test(req.path);
    sendPublic(res, await quranResource(req), editable);
  }
});
