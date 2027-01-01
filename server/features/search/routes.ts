import { suggestionLimit, suggestionPage } from "../../../shared/suggestion-page.js";
import { cleanSearchQuery } from "../../../shared/search-query.js";
import { quranSources } from "../../../shared/study-search.js";
import { dictionaryVersion } from "../quran/dictionary.js";
import * as searchModule from "./catalogSuggestions.js";
import { modalCatalog } from "./modal.js";
import { sendCachedReader } from "../../http/readerCache.js";
import { Router } from "express";
import { integer, pageOf, settings } from "../../db.js";
import { resultPage } from "./resultPage.js";
import { autocompleteSuggestions, search } from "./searchService.js";

// Copied RTL text may carry invisible direction controls. Strip them
// before cache lookup as well as reference parsing and phrase expansion.
export function searchParams(query: import("express").Request["query"]) {
  const filters = { ...query };
  if (typeof filters.q === "string")
    filters.q = cleanSearchQuery(filters.q);
  return filters;
}

export const searchRoutes = Router();

searchRoutes.get("/search", async (req, res) => {
  const filters = searchParams(req.query);
  if (filters.view === "results") {
    if (filters.area === "quran" && !filters.b && !filters.tafsir && !filters.corpus)
      Object.assign(filters, { b: quranSources });
    const page = pageOf({
      ...filters,
      limit: filters.limit ?? String(settings.search.itemsPerPage),
      offset: filters.offset ?? filters.o,
    });
    const revision = searchModule.catalogResponseVersion + "-ayahs-v3-dictionary-" + await dictionaryVersion();
    await sendCachedReader(res, ["search-results", filters, page], () => resultPage(filters.q, filters, page), revision);
    return;
  }
  await sendCachedReader(res, ["search", filters], () => search(filters.q, filters, pageOf(filters)), searchModule.catalogResponseVersion);
});
searchRoutes.get("/reader/autocomplete", async (req, res) => {
  const filters = searchParams(req.query);
  await sendCachedReader(res, ["autocomplete", filters], () => search(filters.q, filters, { size: 8, offset: 0 }), searchModule.catalogResponseVersion);
});

searchRoutes.get("/search/filters", async (_req, res) =>
  sendCachedReader(res, ["search-control", "study-v2"], modalCatalog),
);
searchRoutes.get("/search/suggestions", async (req, res) => {
  const source = searchModule;
  const quran = req.query.area === "quran";
  const filters = searchParams(req.query);
  if (quran && !filters.b && !filters.tafsir && !filters.corpus && !filters.book)
    filters.b = quranSources;
  const term = source.truncateQuery(String(filters.q || ""));
  if (req.query.part === "notebook") {
    const offset = integer(req.query.offset ?? "0", 0, 1000000);
    const corpus = quran ? "quran" : "hadith";
    const scope = { b: corpus, corpus };
    await sendCachedReader(res, ["notebook-suggestions", term, corpus, offset], async () => {
      const page = { size: suggestionLimit * 2, offset };
      const relevant = (row: {type:string}) => row.type.toLowerCase() === (quran ? "ayah" : "hadith");
      if (!offset) {
        const catalog = await autocompleteSuggestions(term, scope, quran, "catalog", page);
        const direct = catalog.filter(row => row.is_reference && relevant(row));
        if (direct.length) return suggestionPage(direct, offset);
      }
      const hits = await autocompleteSuggestions(term, scope, quran, "index", page);
      return suggestionPage(hits.filter(relevant), offset);
    }, searchModule.catalogResponseVersion);
    return;
  }
  await sendCachedReader(res, ["suggestions", term, filters], async () => {
    const matches = await autocompleteSuggestions(term, filters, quran, req.query.part);
    return {items: quran && req.query.mode === "mushaf" ? await source.withQuranMushafPages(matches) : matches};
  }, source.catalogResponseVersion);
});
