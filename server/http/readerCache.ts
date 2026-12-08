import { openCorpus } from "./corpusStore.js";
import { readerBodyDependencies } from "../../shared/reader-body-tags.js";
import { join } from "node:path";
import { settings } from "../../scripts/config.js";
import { queryRequest } from "../slowQuery.js";
import { cacheCorpus, corpusKey, invalidateCorpusTags, invalidateCorpus } from "./corpusCache.js";

const directory = () => join(settings.publication.stateDir, "cache");
export function invalidateReaderCache(tag?: string) {
  return invalidateCorpus(directory(), tag);
}

// The MySQL job and SQLite eviction cannot commit together. Keep a receipt
// with the eviction until MySQL acknowledges it, so a retry preserves warm pages.
export async function publishReaderEdit(job: string, tag?: string, gradeDocuments: string[] = []) {
  const db = await openCorpus(directory());
  await db.transaction(async write => {
    const first = await write("INSERT OR IGNORE INTO corpus_edits(tag) VALUES(?) RETURNING seq", ["published:" + job]);
    if (!first) return;
    if (gradeDocuments.length) {
      await write("INSERT OR IGNORE INTO reader_grade_jobs(document,job) SELECT value,? FROM json_each(?)",
        [job, JSON.stringify(gradeDocuments)]);
    }
    if (tag) await write("INSERT OR REPLACE INTO corpus_edits(tag) VALUES(?),('reader:content-edit')", [tag]);
    else await write("UPDATE reader_state SET generation=generation+1 WHERE id=1");
  }, "publishEdit");
}

export async function forgetReaderEdit(job: string) {
  await (await openCorpus(directory())).transaction(async write => {
    await write("DELETE FROM reader_grade_jobs WHERE job=?", [job]);
    await write("DELETE FROM corpus_edits WHERE tag=?", ["published:" + job]);
  }, "forgetEdit");
}

export async function pendingGradeDocuments(ids: string[]): Promise<Set<string>> {
  const row = await (await openCorpus(directory())).read<{ids:string}>(`SELECT json_group_array(value) AS ids
    FROM json_each(?) WHERE EXISTS (SELECT 1 FROM reader_grade_jobs WHERE document=value)`, [JSON.stringify(ids)]);
  return new Set(JSON.parse(row!.ids));
}

export function flushReaderTags(tags: string[]) {
  return invalidateCorpusTags(directory(), tags.length ? [...tags, "reader:content-edit"] : tags);
}

export function cachedReader<T>(
  identity: unknown[],
  build: () => Promise<T>,
  responseVersion?: string,
): Promise<T> {
  const request = queryRequest.getStore();
  const address = ["reader-v3", ...identity];
  if (responseVersion !== undefined) address.push(responseVersion);
  if (request?.flushKeys) {
    request.flushKeys.add(corpusKey(address, true));
    request.flushKeys.add(corpusKey(address, false));
  }
  if (request?.freshReader) return build();
  return cacheCorpus(
    directory(),
    address,
    request?.flushKeys ? () => queryRequest.run({...request, flushKeys: undefined, skipReaderIndex: true}, build) : build,
    (result) => {
      if (result === "miss" && settings.logging.emitCacheMisses)
        console.info(JSON.stringify({ timestamp: new Date().toISOString(), event: "cache_miss", service: "api",
          cache: identity[0], url: request?.url, apiUrl: request?.apiUrl }));
      if (request) (request.readerCache ??= []).push(result);
    },
    data => ({ ...readerBodyDependencies(data, identity), validUntil: request?.indexedUntil }),
    true,
    settings.publication.readerImportsPublishEdits === true,
  );
}
export function cachedSharhSequence<T>(
  bookId: number,
  build: () => Promise<T>,
): Promise<T> {
  if (!Number.isSafeInteger(bookId) || bookId < 1) return build();
  return cachedReader(["sharh-sequence", bookId], build);
}
