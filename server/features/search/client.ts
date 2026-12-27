import { arabicPhrases } from "./arabicPhrases.js";
import type { FederatedMultiSearchParams, SearchParams } from "meilisearch";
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
  const client = searchClient();
  const index = client.index<Document>(indexName);
  return async (query: string, options: SearchParams) => {
    const start = performance.now();
    let failed = true;
    try {
      // Short Arabic fragments can be misclassified. Leave mixed queries
      // and explicit caller choices alone.
      if (!options.locales && /[ء-غف-ي]/u.test(query) &&
          !/(?!\p{Script=Arabic})\p{L}/u.test(query))
        options = { ...options, locales: ["ara"] };
      const phrases = arabicPhrases(query);
      const literal = separateArabicTerms(query);
      if (!phrases.length) {
        const result = await index.search(literal, options);
        failed = false;
        return result;
      }
      // Federate on the same index so Meili deduplicates before pagination
      // and computes facets across all matches under the original scope.
      const { limit, offset, facets, ...scope } = options;
      const result = await client.multiSearch<FederatedMultiSearchParams, Document>({
        federation: { limit, offset, facetsByIndex: facets ? { [indexName]: facets } : undefined },
        queries: [
          { ...scope, indexUid: indexName, q: literal },
          ...phrases.map((phrase, i) => ({
            ...scope, indexUid: indexName, q: '"' + phrase + '"',
            matchingStrategy: "all" as const,
            federationOptions: { weight: i === 0 ? 1.3 : 1.1 },
          })),
        ],
      });
      result.facetDistribution = result.facetsByIndex?.[indexName]?.distribution;
      failed = false;
      return result;
    } finally {
      logSlowQuery(start, failed, () => ({ engine: "meilisearch", operation, index: indexName }));
    }
  };
}
