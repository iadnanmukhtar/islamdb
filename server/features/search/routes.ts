import * as searchModule from "./catalogSuggestions.js";
import { modalCatalog } from "./modal.js";
import { sendPublic } from "../../http/sendPublic.js";
import { Router } from "express";
import { pageOf, settings } from "../../db.js";
import { resultPage } from "./resultPage.js";
import { autocompleteSuggestions, search } from "./searchService.js";

export const searchRoutes = Router();

searchRoutes.get("/search", async (req, res) => {
  if (req.query.view === "results") {
    const filters = { ...req.query };
    if (filters.area === "quran" && !filters.b && !filters.tafsir && !filters.corpus)
      Object.assign(filters, { b: ["quran", "translations", "tafsir"] });
    const page = pageOf({
      ...filters,
      limit: filters.limit ?? String(settings.search.itemsPerPage),
      offset: filters.offset ?? filters.o,
    });
    res.json(await resultPage(req.query.q, filters, page));
    return;
  }
  res.json(await search(req.query.q, req.query, pageOf(req.query)));
});
searchRoutes.get("/reader/autocomplete", async (req, res) => {
  res.json(await search(req.query.q, req.query, { size: 8, offset: 0 }));
});

searchRoutes.get("/search/filters", async (_req, res) =>
  sendPublic(res, await modalCatalog()),
);
searchRoutes.get("/search/suggestions", async (req, res) => {
  const source = searchModule;
  const quran = req.query.area === "quran";
  const filters = { ...req.query };
  if (quran && !filters.b && !filters.tafsir && !filters.corpus && !filters.book)
    filters.b = ["quran", "translations", "tafsir"];
  const term = source.truncateQuery(String(req.query.q || ""));
  const matches = await autocompleteSuggestions(term, filters, quran);
  res.json({
    items: quran && req.query.mode === "mushaf"
      ? await source.withQuranMushafPages(matches)
      : matches,
  });
});
