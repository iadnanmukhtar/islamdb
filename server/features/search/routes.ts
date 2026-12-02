import { modalCatalog, expandModalFilters } from "./modal.js";
import { shared } from "../../shared.js";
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
  const { books, commentaries } = await expandModalFilters(req.query);
  const source = shared("./lib/Search");
  const quran = req.query.area === "quran";
  const term = source.truncateQuery(String(req.query.q || ""));
  const exactFilters = ["book", "corpus", "category"].some(name => req.query[name] !== undefined);
  const catalog = (globalThis as typeof globalThis & {
    booksByAlias: Map<string, { type: string }>;
  }).booksByAlias;
  const scopes = books.map(book => book === "tafsir" ? "commentaries" : book);
  if (commentaries.length && !scopes.includes("commentaries")) scopes.push("commentaries");
  const textOnly = scopes.length === 1 && scopes[0] === "quran";
  const lookup = (filters: string[], aliases: string[]) => autocompleteSuggestions(
    term, quran ? filters : source.generalContentFilters(filters),
    { tafsirAliases: aliases, generalSearch: !quran },
  );

  async function indexedMatches() {
    const { items } = await search(term, req.query, { size: 10, offset: 0 });
    return items.map(hit => {
      const ref = hit.url.match(/(?:^|\/)(quran:\d+:\d+(?:-\d+)?)(?:$|\?)/)?.[1];
      return {
        url: hit.url, ref, is_quran: !!ref, type: hit.corpus === "quran" ? "Ayah" : hit.corpus,
        label: hit.title, fragment: hit.snippet, metadata_en: hit.book,
        lang: /\p{Script=Arabic}/u.test(term) ? "ar" : "en",
      };
    });
  }

  let matches;
  if (exactFilters) {
    // Legacy search URLs intersect these fields with the modal selections.
    matches = await indexedMatches();
  } else {
    const hadith = scopes.filter(scope => scope === "hadith" || catalog.get(scope)?.type === "hadith");
    const other = scopes.filter(scope => !hadith.includes(scope));
    if (!quran && hadith.length && other.length) {
      // The shared autocomplete needs a separate book scope to resolve exact references.
      const [reports, rest] = await Promise.all([lookup(hadith, []), lookup(other, commentaries)]);
      const combined = Array.from({ length: 10 }, (_, i) => [reports[i], rest[i]]).flat().filter(Boolean);
      matches = [...new Map(combined.map(row => [row.url, row])).values()].slice(0, 10);
    } else {
      matches = await lookup(quran && !scopes.length ? ["quran", "commentaries"] : scopes, commentaries);
    }
    const allowsTranslations = scopes.includes("translations") ||
      commentaries.some(alias => catalog.get(alias)?.type === "trans");
    if (scopes.includes("quran") && !allowsTranslations)
      matches = matches.filter((row: {type: string}) => row.type !== "Translation");
    if (textOnly && !matches.length && term.length >= 2 && !source.isExpressionQuery(term))
      matches = await indexedMatches();
  }
  res.json({
    items: quran && req.query.mode === "mushaf"
      ? await source.a_withQuranMushafPages(matches)
      : matches,
  });
});
