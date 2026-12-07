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
