import { canonicalHadithEnabled } from "../../../scripts/config.js";
import { canonicalHadithPath } from "../../../shared/canonical-hadith-routes.js";
import { addTiming } from "../../../shared/request-timings.js";
import { escapeHtml } from "./html.js";
import * as searchModule from "./catalogSuggestions.js";
import surahs from "../quran/services/Surahs.js";
import contentIdentity from "../notebook/services/ContentIdentity.js";
import runtime from "../../runtime.js";
import { logSlowQuery, queryRequest } from "../../slowQuery.js";
import type { SearchParams } from "meilisearch";
import { createHash } from "node:crypto";
import { indexName, searchClient } from "./client.js";
import { HttpError, rows, type Page } from "../../db.js";
import { publicArticle } from "../notebook/publicArticle.js";
import { expandModalFilters } from "./modal.js";
import { searchText } from "./searchText.js";
import { sources } from "./sources.js";

export { indexName, searchClient } from "./client.js";
export const maxSearchResults = 1000;

export function corpusSearch(operation: string) {
  const index = searchClient().index<Document>(indexName);
  return async (query: string, options: SearchParams) => {
    const start = performance.now();
    let failed = true;
    try {
      const result = await index.search(query, options);
      addTiming(queryRequest.getStore()?.timings, "meili-engine", result.processingTimeMs);
      failed = false;
      return result;
    } finally {
      addTiming(queryRequest.getStore()?.timings, "meili-request", performance.now() - start);
      logSlowQuery(start, failed, () => ({ engine: "meilisearch", operation, index: indexName }));
    }
  };
}

export function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed]/gu, "")
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/ة/gu, "ه");
}
export function snippet(text: string, query: string, full = false) {
  const terms: string[] = normalize(query).match(/[\p{L}\p{N}]+/gu) || [];
  const tokens = [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
  const words = tokens.map(token => normalize(token[0]));
  const matches = tokens.filter((_, i) =>
    terms.some(term => words[i].includes(term)),
  );
  let matchStart = matches[0]?.index ?? 0;
  let matchEnd = matchStart;
  if (!full && terms.length > 1) {
    // Prefer nearby words in query order, allowing omissions in quoted variants.
    let bestCount = 0, bestSpan = Infinity;
    for (let i = 0; i < words.length; i++) {
      let term = terms.indexOf(words[i]);
      if (term < 0) continue;
      let count = 1, last = i;
      for (let j = i + 1; j < Math.min(words.length, i + terms.length + 4); j++) {
        const next = terms.indexOf(words[j], term + 1);
        if (next < 0) continue;
        term = next;
        count++;
        last = j;
        if (term === terms.length - 1) break;
      }
      const span = last - i;
      if (count > bestCount || (count === bestCount && span < bestSpan)) {
        bestCount = count;
        bestSpan = span;
        matchStart = tokens[i].index;
        matchEnd = tokens[last].index + tokens[last][0].length;
        if (count === terms.length && span === count - 1) break;
      }
    }
  }
  const start = full ? 0 : Math.max(0, matchStart - 65);
  const end = full ? text.length : Math.min(text.length, Math.max(start + 260, matchEnd));
  let cursor = start,
    html = start ? "…" : "";
  for (const token of matches) {
    if (token.index < start) continue;
    if (token.index >= end) break;
    html +=
      escapeHtml(text.slice(cursor, token.index)) +
      "<mark>" +
      escapeHtml(token[0].slice(0, end - token.index)) +
      "</mark>";
    cursor = Math.min(end, token.index + token[0].length);
  }
  return (
    html + escapeHtml(text.slice(cursor, end)) + (end < text.length ? "…" : "")
  );
}
export interface Suggestion {
  value?: string;
  is_reference?: boolean;
  lang?: string;
  metadata_en?: string;
  metadata_ar?: string;
  fragment?: string;
  label?: string;
  type: string;
  url: string;
  ref?: string;
  is_quran?: boolean;
  mushaf_page?: number;
}

export async function autocompleteSuggestions(term: string, filters: Record<string, unknown>, quran: boolean) {
  const source = searchModule;
  if (term.trim().length < 2 || source.isExpressionQuery(term)) return [];
  const { books, commentaries } = await expandModalFilters(filters);
  const scopes = books.map(book => book === "tafsir" ? "commentaries" : book);
  if (commentaries.length && !scopes.includes("commentaries")) scopes.push("commentaries");
  const exact = ["book", "corpus", "category"].some(key => filters[key] !== undefined);
  const options = { generalSearch: !quran, tafsirAliases: commentaries };
  const catalog = runtime.booksByAlias;
  const aliases = scopes.filter(scope => scope === "hadith" || catalog.get(scope)?.type === "hadith");
  const other = scopes.filter(scope => !aliases.includes(scope));
  const groups = !quran && aliases.length && other.length ? [aliases, other] : [scopes];
  const generated: Suggestion[] = exact ? [] : groups.flatMap(group =>
    source.catalogSuggestions(term, quran ? group : source.generalContentFilters(group), options));
  const allowsTranslations = scopes.includes("translations") ||
    commentaries.some(alias => catalog.get(alias)?.type === "trans");
  const matches = new Map<string, Suggestion>();
  for (const row of generated) {
    if (!canonicalHadithEnabled && canonicalHadithPath(row.url)) continue;
    if (row.type === "Translation" && scopes.includes("quran") && !allowsTranslations) continue;
    matches.set(row.url, { ...row, fragment: snippet(row.label || "", term, true) });
  }

  const page = { size: 10, offset: 0 };
  const mixedQuran = quran && !exact && scopes.includes("quran") && scopes.length > 1;
  const searches = mixedQuran ? [{...filters, corpus: "quran"}, filters] : [filters];
  const items = (await Promise.all(searches.map(scope => search(term, scope, page, "all"))))
    .flatMap(result => result.items);
  for (const hit of items) {
    if (matches.has(hit.url)) continue;
    const ref = hit.url.match(/(?:^|\/)(quran:\d+:\d+(?:-\d+)?)(?:$|\?)/)?.[1];
    const type = hit.corpus === "quran" ? "Ayah" : hit.corpus === "translation" ? "Translation" : hit.corpus;
    const book = catalog.get(hit.book);
    const surah = ref ? surahs.find(ref.split(":")[1]) : null;
    const row = {
      url: hit.url, ref, is_quran: !!ref, type, label: hit.title, fragment: hit.snippet,
      lang: /\p{Script=Arabic}/u.test(term) ? "ar" : "en",
      metadata_ar: [book?.shortName, surah?.name_ar].filter(Boolean).join(" · "),
      metadata_en: [ref || hit.url.slice(1), book?.shortName_en || hit.book].filter(Boolean).join(" · "),
    };
    matches.set(row.url, row);
  }
  return [...matches.values()].slice(0, 10);
}
export interface Document {
  id: string;
  sourceId: string;
  corpus: string;
  book: string;
  category: string;
  url: string;
  title: string;
  original: string;
  normalized_text: string;
  canonicalTopic?: string;
  canonicalTitle?: string;
  canonicalTitleEn?: string;
  primaryGrade?: Record<string, any> | null;
  readerStamp?: string;
  readerPayload?: string;
  reportGrades?: import("../hadith/gradeIndex.js").ReportGrades;
  revision?: string;
  isBlog?: boolean;
}
export function toDocument(
  source: string,
  row: Record<string, unknown>,
): Document {
  const original =
      source === "article"
        ? [row.subtitle, publicArticle(String(row.original || "")).text]
            .filter(Boolean)
            .join("\n")
        : String(row.original || ""),
    title = row.postKind === "note" ? contentIdentity.postTitle(row.title, original, "note") : String(row.title || ""),
    url = String(row.url);
  const doc: Document = {
    id: source + "_" + row.sourceId,
    sourceId: String(row.sourceId),
    corpus: String(row.corpus),
    book: String(row.book),
    category: String(row.category || ""),
    url,
    title,
    original,
    normalized_text: normalize(
      [title, original, row.morphology, row.canonicalTitle, row.canonicalTitleEn].filter(Boolean).join("\n"),
    ),
  };
  if (row.canonicalTopic) {
    doc.canonicalTopic = String(row.canonicalTopic);
    doc.canonicalTitle = String(row.canonicalTitle);
    doc.canonicalTitleEn = String(row.canonicalTitleEn);
  }
  if (row.readerStamp && (source === "commentary" || (source === "record" && row.corpus === "quran"))) {
    doc.readerStamp = String(row.readerStamp);
    doc.readerPayload = JSON.stringify(Object.fromEntries(Object.entries(row)
      .filter(([key]) => key.startsWith("reader_"))
      .map(([key, value]) => [key.slice(7), value])));
  }
  if (row.reportGrades) {
    doc.reportGrades = row.reportGrades as Document["reportGrades"];
    doc.primaryGrade = row.primaryGrade as Document["primaryGrade"];
  }
  if (source === "article") {
    doc.isBlog = Boolean(Number(row.isBlog));
    doc.revision = createHash("sha256")
      .update(JSON.stringify([url, title, original, doc.category]))
      .digest("hex");
  }
  return doc;
}
export async function searchFilters(q: unknown, filters: Record<string, unknown>) {
  if (typeof q !== "string" || !q.trim() || q.length > 300)
    throw new HttpError(400, "Provide a query of 1–300 characters");
  const filter: string[] = [];
  for (const field of ["corpus", "book", "category"]) {
    if (filters[field] === undefined) continue;
    const value = filters[field];
    if (typeof value !== "string" || !value || value.length > 150)
      throw new HttpError(400, "Invalid search filter");
    filter.push(field + " = " + JSON.stringify(value));
  }
  let articleScope = "";
  const { books, commentaries } = filters.b !== undefined || filters.tafsir !== undefined
    ? await expandModalFilters(filters) : { books: [], commentaries: [] };
  if (books.length || commentaries.length) {
    const clauses = new Set<string>();
    const corpora = [
      "toc",
      "quran",
      "tafsir",
      "hadith",
      "sharh",
      "sirah",
      "blog",
      "community",
      "translations",
    ];
    const catalog = runtime.booksByAlias;
    const specificTypes = new Set(
      books
        .filter((v) => !corpora.includes(v))
        .map((v) => catalog.get(v)?.type),
    );
    for (const alias of commentaries) {
      const type = catalog.get(alias)?.type;
      if (type) specificTypes.add(type === "trans" ? "translations" : type);
    }
    for (const value of books) {
      if (corpora.includes(value) && specificTypes.has(value)) continue;
      const corpus =
        value === "translations"
          ? "translation"
          : value === "blog"
            ? "community"
            : value;
      clauses.add(
        corpora.includes(value)
          ? "corpus = " + JSON.stringify(corpus)
          : "book = " + JSON.stringify(value),
      );
    }
    for (const alias of commentaries)
      clauses.add("book = " + JSON.stringify(alias));
    if (clauses.size) filter.push("(" + [...clauses].join(" OR ") + ")");
    if (books.includes("blog") !== books.includes("community"))
      articleScope = books.includes("blog") ? "blog" : "community";
  }
  if (!canonicalHadithEnabled && !(books.length === 1 && books[0] === "quran" && !commentaries.length))
    filter.push('(book != "index" OR book NOT EXISTS)');
  return { filter, articleScope, books, commentaries };
}

export async function search(q: unknown, filters: Record<string, unknown>, page: Page, matchingStrategy?: "all") {
  const { filter, articleScope } = await searchFilters(q, filters);
  const searchIndex = corpusSearch("search");
  const fetchHits = (offset: number) =>
    searchIndex(normalize(q as string), {
      matchingStrategy,
      filter,
      facets: ["corpus", "book", "category"],
      limit: Math.min(page.size + 1, Math.max(0, maxSearchResults - offset)),
      offset,
      attributesToRetrieve: [
        "id",
        "corpus",
        "sourceId",
        "book",
        "category",
        "title",
        "url",
        "original",
        "revision",
        "isBlog",
      ],
    });
  let result = await fetchHits(page.offset);
  const hits: Document[] = [];
  let nextOffset: number | null = null;
  let offset = page.offset;
  // Blog imports and Community articles share the existing index corpus.
  for (;;) {
    for (const hit of result.hits) {
      if (
        !articleScope ||
        hit.corpus !== "community" ||
        (hit.isBlog ?? hit.url.startsWith("/blog/")) === (articleScope === "blog")
      ) {
        if (hits.length === page.size) {
          nextOffset = offset;
          break;
        }
        hits.push(hit);
      }
      offset++;
    }
    if (nextOffset !== null || offset >= maxSearchResults || result.hits.length < page.size + 1) break;
    result = await fetchHits(offset);
  }
  // An article can be edited or withdrawn between index generations.
  const articles = hits.filter((hit) => hit.corpus === "community");
  const current = new Map<string, string | undefined>();
  if (articles.length) {
    const s = sources.article;
    const live = await rows(
      `SELECT p.id sourceId,${s.fields} FROM ${s.from} WHERE ${s.where}
      AND p.id IN (${articles.map(() => "?").join(",")})`,
      articles.map((hit) => hit.sourceId),
    );
    for (const row of live)
      current.set(String(row.sourceId), toDocument("article", row).revision);
  }
  return {
    items: hits
      .filter(
        (h) =>
          h.corpus !== "community" ||
          (current.get(h.sourceId) === h.revision && current.has(h.sourceId)),
      )
      .map((h) => ({
        id: h.id,
        corpus: h.corpus,
        book: h.book,
        category: h.category,
        url: h.url,
        title: searchText(h.title),
        snippet: snippet(searchText(h.original), String(q)),
      })),
    facets: result.facetDistribution,
    nextOffset,
  };
}
