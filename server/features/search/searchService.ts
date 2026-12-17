import { escapeHtml } from "./html.js";
import * as searchModule from "./catalogSuggestions.js";
import surahs from "../quran/services/Surahs.js";
import contentIdentity from "../notebook/services/ContentIdentity.js";
import runtime from "../../runtime.js";
import { logSlowQuery } from "../../slowQuery.js";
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

// Meilisearch can lose adjacent Arabic hits when it processes terms together
// (e.g. بعد وصيه in 4:11 and 4:12). Empty quotes separate terms without
// requiring an exact match or disabling prefix search on the final word.
export function separateArabicTerms(query: string) {
  if (query.includes('"')) return query;
  return query.replace(/(\p{Script=Arabic})\s+(?=\p{Script=Arabic})/gu, '$1 "" ');
}

export function corpusSearch(operation: string) {
  const index = searchClient().index<Document>(indexName);
  return async (query: string, options: SearchParams) => {
    const start = performance.now();
    let failed = true;
    try {
      const result = await index.search(separateArabicTerms(query), options);
      failed = false;
      return result;
    } finally {
      logSlowQuery(start, failed, () => ({ engine: "meilisearch", operation, index: indexName }));
    }
  };
}

export function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed\u08f0-\u08f2]/gu, "")
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/ة/gu, "ه");
}
export function snippet(text: string, query: string, full = false) {
  const terms: string[] = normalize(query).match(/[\p{L}\p{N}]+/gu) || [];
  const findPhrase = !full && terms.length > 1;
  const tokens: RegExpExecArray[] = [];
  const words: string[] = [];
  const matches: RegExpExecArray[] = [];
  const excerptStart = (at: number) => Math.max(0, at - 65);
  const excerptLength = 260;
  let scanUntil = Infinity;
  let matchStart = 0, matchEnd = 0;
  if (terms.length) {
    for (const token of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      // A single-term excerpt is fixed once its first match is found.
      if (token.index >= scanUntil) break;
      const word = normalize(token[0]);
      if (findPhrase) {
        tokens.push(token);
        words.push(word);
      }
      if (terms.some(term => word.includes(term))) {
        if (!matches.length) {
          matchStart = token.index;
          if (!full && !findPhrase) scanUntil = excerptStart(matchStart) + excerptLength;
        }
        matches.push(token);
      }
    }
  }
  if (findPhrase) {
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
  const start = full ? 0 : excerptStart(matchStart);
  const end = full ? text.length : Math.min(text.length, Math.max(start + excerptLength, matchEnd));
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

export async function autocompleteSuggestions(term: string, filters: Record<string, unknown>, quran: boolean, part?: unknown) {
  const source = searchModule;
  if (term.trim().length < 2 || source.isExpressionQuery(term)) return [];
  validateQuery(term);
  const { books, commentaries } = await expandModalFilters(filters);
  const scopes = books.map(book => book === "tafsir" ? "commentaries" : book);
  if (commentaries.length && !scopes.includes("commentaries")) scopes.push("commentaries");
  const exact = ["book", "corpus", "category"].some(key => filters[key] !== undefined);
  const catalog = runtime.booksByAlias;
  const matches = new Map<string, Suggestion>();
  if (part !== "index" && !filters.category) {
    const generated = await source.catalogSuggestions(term, source.catalogScope(filters, books, commentaries));
    for (const row of generated) {
      matches.set(row.url, { ...row, fragment: snippet(row.label || "", term, true) });
    }
  }
  const page = { size: 10, offset: 0 };
  if (part === "catalog") return [...matches.values()].slice(0, page.size);
  const mixedQuran = quran && !exact && scopes.includes("quran") && scopes.length > 1;
  const searches = mixedQuran ? [{...filters, corpus: "quran"}, filters] : [filters];
  const items = (await Promise.all(searches.map(scope => search(term, scope, page, "suggestions"))))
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
  return [...matches.values()].slice(0, page.size);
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
  // Keep the reader script in original for snippets. Only substitute the
  // verse body in the search copy, leaving translations and notes intact.
  const alternate = source === "record" && row.corpus === "quran"
    ? String(row.reader_body_ar_alt ?? "").trim() : "";
  const searchable = alternate && row.reader_body
    ? original.replace(String(row.reader_body), () => alternate)
    : original;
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
      [title, searchable, row.morphology, row.canonicalTitle, row.canonicalTitleEn].filter(Boolean).join("\n"),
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
function validateQuery(q: unknown) {
  if (typeof q !== "string" || !q.trim() || q.length > 300)
    throw new HttpError(400, "Provide a query of 1–300 characters");
}

// Virtual documents repeat the source text. In broad searches keep one only
// when its note supplies a match missing from the source itself.
type NoteMatch = { id: string; reportId: string; notes: string; source: string };

export function filterNoteHits<T extends { id: string }>(
  hits: T[], query: string, candidates: NoteMatch[], seen: Set<string>,
) {
  const words = (text: string) => normalize(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const terms = (normalize(query).match(/"[^"]+"|[\p{L}\p{N}]+/gu) || [])
    .map(words).filter(Boolean).map(term => " " + term);
  const matches = new Map<string, string>();
  for (const row of candidates) {
    const notes = " " + words(row.notes);
    if (!terms.some(term => notes.includes(term))) continue;
    const source = " " + words(row.source);
    const missing = terms.filter(term => !source.includes(term));
    if (missing.length && missing.every(term => notes.includes(term)))
      matches.set("virtual_" + row.id, "record_" + row.reportId);
  }
  return hits.filter(hit => {
    if (!hit.id.startsWith("record_") && !hit.id.startsWith("virtual_")) return true;
    const key = hit.id.startsWith("virtual_") ? matches.get(hit.id) : hit.id;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function uniqueHadithHits(hits: Document[], query: string, general: boolean, seen = new Set<string>()) {
  if (!general) return hits;
  const ids = hits.filter(hit => hit.id.startsWith("virtual_")).map(hit => hit.sourceId);
  if (!ids.length) return filterNoteHits(hits, query, [], seen);
  const data = await rows(
    `SELECT v.id,v.hadithId reportId,CONCAT_WS(' ',v.note,v.note_en) notes,
       CONCAT_WS(' ',h.title,h.title_en,h.chain,h.body,h.chain_en,h.body_en,h.footnote,h.footnote_en) source
     FROM hadiths_virtual v JOIN books b ON b.id=v.bookId JOIN hadiths h ON h.id=v.hadithId
     WHERE b.hidden=0 AND v.id IN (${ids.map(() => "?")})
       AND (v.note<>'' OR v.note_en<>'')`, ids);
  return filterNoteHits(hits, query, data.map(({ id, reportId, notes, source }) =>
    ({ id, reportId, notes, source })), seen);
}

export async function searchFilters(q: unknown, filters: Record<string, unknown>) {
  validateQuery(q);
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
  const general = !filters.book && (!filters.corpus || filters.corpus === "hadith") && !books.some(alias => runtime.booksByAlias.get(alias)?.virtual);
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
  return { filter, articleScope, books, commentaries, general };
}

export async function search(q: unknown, filters: Record<string, unknown>, page: Page, mode?: "suggestions") {
  const { filter, articleScope, general } = await searchFilters(q, filters);
  const searchIndex = corpusSearch(mode || "search");
  const start = general ? 0 : page.offset;
  const end = page.offset - start + page.size;
  const target = end + (mode ? 0 : 1);
  let batchSize = Math.min(maxSearchResults, target);
  const fetchHits = (offset: number) =>
    searchIndex(normalize(q as string), {
      matchingStrategy: mode ? "all" : undefined,
      filter,
      facets: mode ? undefined : ["corpus", "book", "category"],
      limit: Math.min(batchSize, Math.max(0, maxSearchResults - offset)),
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
  // Rebuild the ranked prefix so a note and its source cannot straddle pages.
  let offset = start;
  let result = await fetchHits(offset);
  const seen = new Set<string>();
  const eligible: Document[] = [];
  for (;;) {
    const batch = await uniqueHadithHits(result.hits, String(q), general, seen);
    eligible.push(...batch.filter(hit =>
      !articleScope || hit.corpus !== "community" ||
      (hit.isBlog ?? hit.url.startsWith("/blog/")) === (articleScope === "blog")));
    offset += result.hits.length;
    if (eligible.length >= target || offset >= maxSearchResults || result.hits.length < batchSize) break;
    batchSize = Math.min(maxSearchResults - offset, batchSize * 2);
    result = await fetchHits(offset);
  }
  const hits = eligible.slice(end - page.size, end);
  const nextOffset = eligible.length > end ? start + end : null;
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
