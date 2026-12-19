import type { SearchParams } from "meilisearch";
import { logSlowQuery } from "../../slowQuery.js";
import type { Document } from "./searchService.js";
import { Meilisearch } from "meilisearch";
import { HttpError, settings } from "../../db.js";

export function searchClient(access: "search" | "write" = "search", maxTimeoutMs?: number) {
  const { meilisearch: { host, writeKey, searchKey }, timeoutMs } = settings.search;
  const apiKey = access === "write" ? writeKey : searchKey;
  if (!host || !apiKey)
    throw new HttpError(
      503,
      "Configure the central Meilisearch endpoint and its " + access + " key",
    );
  return new Meilisearch({ host, apiKey, timeout: Math.min(timeoutMs, maxTimeoutMs ?? timeoutMs) });
}
export const indexName = settings.search.meilisearch.index as string;
if (!/^islamdb_[A-Za-z0-9_-]{1,120}$/.test(indexName))
  throw new Error("Expected an islamdb_ search index name");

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
