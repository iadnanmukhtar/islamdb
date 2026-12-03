import { join } from "node:path";
import { settings } from "../../scripts/config.js";
import { queryRequest } from "../slowQuery.js";
import { cacheCorpus, invalidateCorpus } from "./corpusCache.js";

const directory = () => join(settings.publication.stateDir, "cache");
export function invalidateReaderCache() {
  return invalidateCorpus(directory());
}

export function cachedReader<T>(
  identity: unknown[],
  build: () => Promise<T>,
): Promise<T> {
  const request = queryRequest.getStore();
  if (request?.freshReader) return build();
  return cacheCorpus(
    directory(),
    ["reader-v2", ...identity],
    build,
    (result) => {
      if (request) (request.readerCache ??= []).push(result);
    },
  );
}
export function cachedSharhSequence<T>(
  bookId: number,
  build: () => Promise<T>,
): Promise<T> {
  if (!Number.isSafeInteger(bookId) || bookId < 1) return build();
  return cachedReader(["sharh-sequence", bookId], build);
}
