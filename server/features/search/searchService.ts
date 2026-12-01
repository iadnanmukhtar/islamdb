import { Meilisearch } from "meilisearch";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { HttpError, rows, settings, type Page } from "../../db.js";
import { publicArticle } from "../../shared.js";
import { expandModalFilters } from "./modal.js";
import { sources } from "./sources.js";

const searchSettingsPath = join(homedir(), ".config/islamdb/search.json");
const privateSettings = existsSync(searchSettingsPath)
  ? JSON.parse(readFileSync(searchSettingsPath, "utf8"))
  : {};

export function searchClient(access: "search" | "write" = "search") {
  const config = { ...settings.meilisearch, ...privateSettings };
  const host = process.env.MEILI_HOST || config.host;
  const apiKey =
    access === "write"
      ? process.env.MEILI_WRITE_KEY || config.writeKey
      : process.env.MEILI_SEARCH_KEY || config.searchKey;
  if (!host || !apiKey)
    throw new HttpError(
      503,
      "Configure the central Meilisearch endpoint and its " + access + " key",
    );
  return new Meilisearch({ host, apiKey, timeout: 30000 });
}
export const indexName = process.env.ISLAMDB_SEARCH_INDEX || "islamdb_v1";
if (!/^islamdb_[A-Za-z0-9_-]{1,120}$/.test(indexName))
  throw new Error("Expected an islamdb_ search index name");

export function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed]/gu, "")
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/ة/gu, "ه");
}
const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function snippet(text: string, query: string) {
  const terms = normalize(query).match(/[\p{L}\p{N}]+/gu) || [];
  const tokens = [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
  const matches = tokens.filter((token) =>
    terms.some((term) => normalize(token[0]).includes(term)),
  );
  const start = Math.max(0, (matches[0]?.index ?? 0) - 65);
  const end = Math.min(text.length, start + 260);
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
  revision?: string;
}
export function toDocument(
  source: string,
  row: Record<string, unknown>,
): Document {
  const title = String(row.title || ""),
    original =
      source === "article"
        ? [row.subtitle, publicArticle(String(row.original || "")).text]
            .filter(Boolean)
            .join("\n")
        : String(row.original || ""),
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
      [title, original, row.morphology].filter(Boolean).join("\n"),
    ),
  };
  if (source === "article")
    doc.revision = createHash("sha256")
      .update(JSON.stringify([url, title, original, doc.category]))
      .digest("hex");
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
  if (filters.b !== undefined || filters.tafsir !== undefined) {
    const { books, commentaries } = await expandModalFilters(filters);
    const clauses = new Set<string>();
    const corpora = [
      "quran",
      "tafsir",
      "hadith",
      "sharh",
      "sirah",
      "blog",
      "community",
      "translations",
    ];
    const catalog = (
      globalThis as typeof globalThis & {
        booksByAlias: Map<string, { type: string }>;
      }
    ).booksByAlias;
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
  return { filter, articleScope };
}

export async function search(q: unknown, filters: Record<string, unknown>, page: Page) {
  const { filter, articleScope } = await searchFilters(q, filters);
  const index = searchClient().index<Document>(indexName);
  const fetchHits = (offset: number) =>
    index.search(normalize(q as string), {
      filter,
      facets: ["corpus", "book", "category"],
      limit: page.size + 1,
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
        hit.url.startsWith("/blog/") === (articleScope === "blog")
      ) {
        if (hits.length === page.size) {
          nextOffset = offset;
          break;
        }
        hits.push(hit);
      }
      offset++;
    }
    if (nextOffset !== null || result.hits.length < page.size + 1) break;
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
        title: h.title,
        snippet: snippet(h.original, String(q)),
      })),
    facets: result.facetDistribution,
    nextOffset,
  };
}
