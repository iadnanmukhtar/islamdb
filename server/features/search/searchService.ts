import { canonicalMatches, prefixPage } from "./canonicalSearch.js";
import { matchesSearchTerm, searchTerms } from "../../../shared/search-query.js";
import { studyFilter, studyLabel } from "../../../shared/study-search.js";
import { canonicalIntroductionPath } from "../../../shared/book-path.js";
import { escapeHtml } from "./html.js";
import * as searchModule from "./catalogSuggestions.js";
import surahs from "../quran/services/Surahs.js";
import contentIdentity from "../notebook/services/ContentIdentity.js";
import runtime from "../../runtime.js";
import { createHash } from "node:crypto";
import { HttpError, rows, type Page } from "../../db.js";
import { publicArticle } from "../notebook/publicArticle.js";
import { referenceParts } from "../library/services/Books.js";
import { headingMatches } from "./headingSearch.js";
import { expandModalFilters } from "./modal.js";
import { searchText, normalize } from "./searchText.js";
import { sources } from "./sources.js";
import { indexHadith, type HadithFields } from "./hadithIndex.js";
import { hadithSearchScope, projectSearchHits, scopedSearch } from "./hadithSearch.js";

export { indexName, searchClient, corpusSearch, separateArabicTerms } from "./client.js";
export const maxSearchResults = 1000;

export { normalize };
export function snippet(text: string, query: string, full = false) {
  const terms = searchTerms(query);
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
      if (matchesSearchTerm(word, terms)) {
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

export async function autocompleteSuggestions(term: string, filters: Record<string, unknown>, quran: boolean, part?: unknown, page: Page = {size:10, offset:0}) {
  const source = searchModule;
  if (term.trim().length < 2 || source.isExpressionQuery(term)) return [];
  validateQuery(term);
  if (filters.headings === "1") {
    if (part === "catalog") return [];
    const result = await search(term, filters, page, "suggestions");
    return result.items.map<Suggestion>(hit => ({
      type: "Heading", url: hit.url, label: hit.title, fragment: hit.snippet,
      lang: /\p{Script=Arabic}/u.test(term) ? "ar" : "en",
      metadata_ar: runtime.booksByAlias.get(hit.book)?.shortName,
      metadata_en: runtime.booksByAlias.get(hit.book)?.shortName_en || hit.book,
    }));
  }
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
  if (part === "catalog") return [...matches.values()].slice(0, page.size);
  const mixedQuran = quran && !exact && scopes.includes("quran") && scopes.length > 1;
  const searches = mixedQuran ? [{...filters, corpus: "quran"}, filters] : [filters];
  const items = (await Promise.all(searches.map(scope => search(term, scope, page, "suggestions"))))
    .flatMap(result => result.items);
  for (const hit of items) {
    if (matches.has(hit.url)) continue;
    const ref = hit.url.match(/(?:^|\/)(quran:\d+:\d+(?:-\d+)?)(?:$|\?)/)?.[1];
    const type = hit.corpus === "ayah_study" ? studyLabel(hit.category) || "Ayah Study" : hit.corpus === "quran" ? "Ayah" : hit.corpus === "translation" ? "Translation" : hit.corpus;
    const book = catalog.get(hit.book);
    const surah = ref ? surahs.find(ref.split(":")[1]) : null;
    const row = {
      url: hit.corpus === "ayah_study" ? hit.url + "&highlight=" + encodeURIComponent(term) : hit.url, ref, is_quran: !!ref, type, label: hit.title, fragment: hit.snippet,
      lang: /\p{Script=Arabic}/u.test(term) ? "ar" : "en",
      metadata_ar: [book?.shortName, surah?.name_ar].filter(Boolean).join(" · "),
      metadata_en: [ref || hit.url.slice(1), book?.shortName_en || hit.book].filter(Boolean).join(" · "),
    };
    matches.set(row.url, row);
  }
  return [...matches.values()].slice(0, page.size);
}
export interface Document extends HadithFields {
  id: string;
  sourceId: string;
  corpus: string;
  book: string | string[];
  bookOrdinal?: number;
  category: string;
  url: string;
  title: string;
  original: string;
  normalized_text: string;
  studyId?: string;
  subtype?: string;
  author?: string;
  tab?: string;
  canonicalTopic?: string;
  canonicalTitle?: string;
  canonicalTitleEn?: string;
  primaryGrade?: Record<string, any> | null;
  readerStamp?: string;
  readerPayload?: string;
  passage?: import("./passageProjection.js").PassageProjection;
  reportGrades?: import("../hadith/gradeIndex.js").ReportGrades;
  revision?: string;
  isBlog?: boolean;
}
export function toDocument(
  source: string,
  row: Record<string, unknown>,
): Document {
  if (source === "virtual") throw Error("Index the owning hadith record instead");
  const original =
      source === "article"
        ? [row.subtitle, publicArticle(String(row.original || "")).text]
            .filter(Boolean)
            .join("\n")
        : String(row.original || ""),
    title = row.postKind === "note" ? contentIdentity.postTitle(row.title, original, "note") : String(row.title || ""),
    url = canonicalIntroductionPath(String(row.url));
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
    ...(row.bookOrdinal != null && { bookOrdinal: Number(row.bookOrdinal) }),
    category: String(row.category || ""),
    url,
    title,
    original,
    normalized_text: normalize(
      Array.isArray(row.virtualReferences) && row.virtualReferences.length
        ? searchable
        : [title, searchable, row.morphology, row.canonicalTitle, row.canonicalTitleEn].filter(Boolean).join("\n"),
    ),
  };
  if (source === "record" && row.corpus === "hadith") indexHadith(doc, row);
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

export async function searchFilters(q: unknown, filters: Record<string, unknown>) {
  validateQuery(q);
  if (filters.headings !== undefined && filters.headings !== "1")
    throw new HttpError(400, "Invalid heading filter");
  const filter: string[] = [];
  for (const field of ["corpus", "book", "category"]) {
    if (filters[field] === undefined) continue;
    const value = filters[field];
    if (typeof value !== "string" || !value || value.length > 150)
      throw new HttpError(400, "Invalid search filter");
    filter.push(field + " = " + JSON.stringify(value));
  }
  let articleScope = "";
  const allowHadith = (!filters.corpus || filters.corpus === "hadith") && !filters.category;
  const needsCatalog = filters.headings === "1" || filters.b !== undefined || filters.tafsir !== undefined ||
    filters.book !== undefined || (allowHadith && referenceParts(String(q)));
  const { books, commentaries } = needsCatalog
    ? await expandModalFilters(filters) : { books: [], commentaries: [] };
  if (filters.headings === "1")
    return { articleScope, books, commentaries, hadith: hadithSearchScope(String(q), null) };
  const aliases: string[] = [];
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
    if (books.some(value => value !== "ayah_study" && studyFilter(value)))
      specificTypes.add("tafsir");
    for (const alias of commentaries) {
      const type = catalog.get(alias)?.type;
      if (type) specificTypes.add(type === "trans" ? "translations" : type);
    }
    for (const value of books) {
      const study = studyFilter(value);
      if (study) {
        clauses.add(study);
        continue;
      }
      if (corpora.includes(value) && specificTypes.has(value)) continue;
      if (value === "tafsir") clauses.add('corpus = "ayah_study"');
      const corpus =
        value === "translations"
          ? "translation"
          : value === "blog"
            ? "community"
            : value;
      if (!corpora.includes(value) && catalog.get(value)?.type === "hadith") aliases.push(value);
      // The general Quran selection includes its authored surah articles.
      // Keep explicit corpus filters and ayah-first ranking independent.
      if (value === "quran") clauses.add('(corpus = "intro" AND book = "quran")');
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
  const exactBook = typeof filters.book === "string" ? filters.book : undefined;
  const includeHadith = allowHadith &&
    (!exactBook || runtime.booksByAlias.get(exactBook)?.type === "hadith") &&
    ((!books.length && !commentaries.length) || books.includes("hadith") || aliases.length > 0);
  // Different placements must not satisfy two disjoint collection filters.
  if (includeHadith && exactBook && aliases.length && !aliases.includes(exactBook))
    filter.push("book IN []");
  const selected = exactBook ? [exactBook] : aliases;
  const hadith = hadithSearchScope(String(q), includeHadith ? selected : null, filter);
  return { articleScope, books, commentaries, hadith };
}

export async function search(q: unknown, filters: Record<string, unknown>, page: Page, mode?: "suggestions") {
  const { articleScope, hadith, books, commentaries } = await searchFilters(q, filters);
  const headingHit = (hit: Awaited<ReturnType<typeof canonicalMatches>>[number]) => {
    const title = (/\p{Script=Arabic}/u.test(String(q)) ? hit.titleAr : hit.titleEn) || hit.titleEn || hit.titleAr;
    return { ...hit, title, snippet: snippet(title, String(q), true), references: undefined, category: "" };
  };
  if (filters.headings === "1") {
    const result = await headingMatches(String(q), filters, books, commentaries, page, maxSearchResults);
    return { ...result, facets: undefined, items: result.items.map(headingHit) };
  }
  const canonical = (await canonicalMatches(String(q), filters, books, commentaries)).slice(0, maxSearchResults);
  const rest = prefixPage(canonical, page);
  const searchIndex = scopedSearch(mode || "search", hadith);
  const start = articleScope ? 0 : rest.offset;
  const end = rest.offset - start + rest.size;
  const target = end + (mode ? 0 : 1);
  let batchSize = Math.min(maxSearchResults, Math.max(1, target));
  const fetchHits = (offset: number) =>
    searchIndex({
      matchingStrategy: mode ? "all" : undefined,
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
        "references",
        "virtualReferences",
        "bodyLength",
        "revision",
        "isBlog",
      ],
    });
  // Only the blog/community split still filters ranked hits in the application.
  let offset = start;
  let result = await fetchHits(offset);
  const eligible: Document[] = [];
  for (;;) {
    eligible.push(...result.hits.filter(hit =>
      !articleScope || hit.corpus !== "community" ||
      (hit.isBlog ?? hit.url.startsWith("/blog/")) === (articleScope === "blog")));
    offset += result.hits.length;
    if (eligible.length >= target || offset >= maxSearchResults || result.hits.length < batchSize) break;
    batchSize = Math.min(maxSearchResults - offset, batchSize * 2);
    result = await fetchHits(offset);
  }
  const hits = await projectSearchHits(eligible.slice(end - rest.size, end), hadith);
  const next = page.offset + page.size;
  const nextOffset = next < maxSearchResults && (next < canonical.length || eligible.length > end) ? next : null;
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
    items: [...rest.items.map(headingHit), ...hits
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
        // Catalog and index suggestions use the same reader URL for a
        // printed number, even if the reader resolves it to a lettered entry.
        url: mode && hadith.reference ? "/" + hadith.reference : canonicalIntroductionPath(h.url),
        references: h.references,
        title: searchText(h.title),
        snippet: snippet(searchText(h.original), String(q)),
      }))],
    facets: result.facetDistribution,
    nextOffset,
  };
}
