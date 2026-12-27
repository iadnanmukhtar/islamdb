import { quranSources } from "../../../shared/study-search.js";
import { dictionaryVersion } from "../quran/dictionary.js";
import * as searchModule from "./catalogSuggestions.js";
import { modalCatalog } from "./modal.js";
import { sendCachedReader } from "../../http/readerCache.js";
import { Router } from "express";
import { pageOf, settings } from "../../db.js";
import { resultPage } from "./resultPage.js";
import { autocompleteSuggestions, search } from "./searchService.js";

export const searchRoutes = Router();

searchRoutes.get("/search", async (req, res) => {
  if (req.query.view === "results") {
    const filters = { ...req.query };
    if (filters.area === "quran" && !filters.b && !filters.tafsir && !filters.corpus)
      Object.assign(filters, { b: quranSources });
    const page = pageOf({
      ...filters,
      limit: filters.limit ?? String(settings.search.itemsPerPage),
      offset: filters.offset ?? filters.o,
    });
    const revision = searchModule.catalogResponseVersion + "-ayahs-v2-dictionary-" + await dictionaryVersion();
    await sendCachedReader(res, ["search-results", filters, page], () => resultPage(req.query.q, filters, page), revision);
    return;
  }
  await sendCachedReader(res, ["search", req.query], () => search(req.query.q, req.query, pageOf(req.query)), searchModule.catalogResponseVersion);
});
searchRoutes.get("/reader/autocomplete", async (req, res) => {
  await sendCachedReader(res, ["autocomplete", req.query], () => search(req.query.q, req.query, { size: 8, offset: 0 }), searchModule.catalogResponseVersion);
});

searchRoutes.get("/search/filters", async (_req, res) =>
  sendCachedReader(res, ["search-control", "study-v2"], modalCatalog),
);
searchRoutes.get("/search/suggestions", async (req, res) => {
  const source = searchModule;
  const quran = req.query.area === "quran";
  const filters = { ...req.query };
  if (quran && !filters.b && !filters.tafsir && !filters.corpus && !filters.book)
    filters.b = quranSources;
  const term = source.truncateQuery(String(req.query.q || ""));
  await sendCachedReader(res, ["suggestions", term, filters], async () => {
    const matches = await autocompleteSuggestions(term, filters, quran, req.query.part);
    return {items: quran && req.query.mode === "mushaf" ? await source.withQuranMushafPages(matches) : matches};
  }, source.catalogResponseVersion);
});
