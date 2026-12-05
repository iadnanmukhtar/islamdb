import { readerBodyTags } from "../../shared/reader-body-tags.js";
import { join } from "node:path";
import { settings } from "../../scripts/config.js";
import { queryRequest } from "../slowQuery.js";
import { cacheCorpus, corpusKey, invalidateCorpusTags, invalidateCorpus } from "./corpusCache.js";

const directory = () => join(settings.publication.stateDir, "cache");
export function invalidateReaderCache(tag?: string) {
  return invalidateCorpus(directory(), tag);
}

export function flushReaderTags(tags: string[]) {
  return invalidateCorpusTags(directory(), tags);
}

export function cachedReader<T>(
  identity: unknown[],
  build: () => Promise<T>,
): Promise<T> {
  const request = queryRequest.getStore();
  const address = ["reader-v3", ...identity];
  if (request?.flushKeys) {
    request.flushKeys.add(corpusKey(address, true));
    request.flushKeys.add(corpusKey(address, false));
  }
  if (request?.freshReader) return build();
  return cacheCorpus(
    directory(),
    address,
    request?.flushKeys ? () => queryRequest.run({...request, flushKeys: undefined}, build) : build,
    (result) => {
      if (result === "miss" && settings.logging.cacheMisses)
        console.info(JSON.stringify({ timestamp: new Date().toISOString(), event: "cache_miss", service: "api",
          cache: identity[0], url: request?.url, apiUrl: request?.apiUrl }));
      if (request) (request.readerCache ??= []).push(result);
    },
    data => readerBodyTags(data, identity),
    true,
  );
}
export function cachedSharhSequence<T>(
  bookId: number,
  build: () => Promise<T>,
): Promise<T> {
  if (!Number.isSafeInteger(bookId) || bookId < 1) return build();
  return cachedReader(["sharh-sequence", bookId], build);
}
