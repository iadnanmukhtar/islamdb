import { defaultReaderPage, staticReaderEntry } from "../../shared/static-reader.js";
import { sunnahBookPath } from "../../shared/sunnah-day.js";
import type { Response } from "express";
import { logFailure } from "../logFailure.js";
import { publicHeaders, sendPublic } from "./sendPublic.js";
import { openCorpus } from "./corpusStore.js";
import { readerBodyDependencies } from "../../shared/reader-body-tags.js";
import { join } from "node:path";
import { settings } from "../../scripts/config.js";
import { queryRequest } from "../slowQuery.js";
import { cacheCorpus, corpusKey, dailyPagePinned, currentCorpusETag, invalidateCorpusTags, invalidateCorpus } from "./corpusCache.js";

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
    if (tag) await write("INSERT OR REPLACE INTO corpus_edits(tag) SELECT value FROM json_each(?)",
      [JSON.stringify(contentEditTags([tag]))]);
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

function contentEditTags(tags: string[]) {
  if (!tags.length) return [];
  // A previously blank introduction can enter a book’s TOC after a heading edit.
  return [...tags, "reader:content-edit", ...(tags.some(tag => tag.startsWith("heading:")) ? ["reader:introductions"] : [])];
}

export function flushReaderTags(tags: string[]) {
  return invalidateCorpusTags(directory(), contentEditTags(tags));
}

function readerAddress(identity: unknown[], responseVersion?: string, dailyPath?: string) {
  const address = [dailyPath ? "reader-daily-page-v1" : staticReaderEntry(identity) ? "reader-static-v1" : "reader-v3", ...identity];
  if (responseVersion !== undefined) address.push(responseVersion);
  return address;
}

export async function sendCachedReader<T>(res: Response, identity: unknown[], build: () => Promise<T>, responseVersion?: string) {
  const request = queryRequest.getStore();
  const [kind, parts, page, source] = identity;
  const ref = kind === "page" && Array.isArray(parts) && parts.length === 1 ? "/" + parts[0] : "";
  const dailyPath = sunnahBookPath.test(ref) && !source && defaultReaderPage(page) &&
    await dailyPagePinned(directory(), ref).catch(() => false) ? ref : undefined;
  if (!request?.freshReader) res.set("X-Reader-Retention", dailyPath ? "daily" : staticReaderEntry(identity) ? "static" : "lru");
  if (res.req.get("If-None-Match") && !request?.freshReader && !request?.flushKeys) {
    const key = corpusKey(readerAddress(identity, responseVersion, dailyPath), true);
    const etag = await currentCorpusETag(directory(), key, settings.publication.readerImportsPublishEdits === true)
      .catch(error => { logFailure("Reader validator lookup failed", error); return undefined; });
    if (etag) {
      res.set("ETag", etag);
      if (res.req.fresh) {
        if (request) (request.readerCache ??= []).push("validated");
        publicHeaders(res, etag, true);
        res.status(304).end();
        return;
      }
      res.removeHeader("ETag");
    }
  }
  const validator: { etag?: string } = {};
  const data = await cachedReader(identity, build, responseVersion, {validator, dailyPath});
  sendPublic(res, data, true, validator.etag);
}

export function cachedReader<T>(
  identity: unknown[],
  build: () => Promise<T>,
  responseVersion?: string,
  options?: {validator?: {etag?: string}; dailyPath?: string; dailySelection?: (data: T) => {day:number; path:string}},
): Promise<T> {
  const request = queryRequest.getStore();
  const address = readerAddress(identity, responseVersion, options?.dailyPath);
  const staticSlot = options?.dailyPath ? "sunnah-page:api:" + corpusKey(identity, true) :
    staticReaderEntry(identity) ? (identity[0] === "sunnah-day" ? "sunnah-day" : corpusKey(identity, true)) : undefined;
  if (request?.flushKeys) {
    request.flushKeys.add(corpusKey(address, true));
    request.flushKeys.add(corpusKey(address, false));
  }
  if (request?.freshReader) return build();
  return cacheCorpus(
    directory(),
    address,
    request && (staticSlot || request.flushKeys) ? () => queryRequest.run({...request, flushKeys: undefined, skipReaderIndex: true}, build) : build,
    (result) => {
      if (result === "miss" && settings.logging.emitCacheMisses)
        console.info(JSON.stringify({ timestamp: new Date().toISOString(), event: "cache_miss", service: "api",
          cache: identity[0], url: request?.url, apiUrl: request?.apiUrl }));
      if (request) (request.readerCache ??= []).push(result);
    },
    data => ({ ...readerBodyDependencies(data, identity), validUntil: request?.indexedUntil }),
    true,
    settings.publication.readerImportsPublishEdits === true,
    undefined, undefined, { ...options, dailySelection: staticSlot ? options?.dailySelection : undefined, staticSlot },
  );
}
export function cachedSharhSequence<T>(
  bookId: number,
  build: () => Promise<T>,
): Promise<T> {
  if (!Number.isSafeInteger(bookId) || bookId < 1) return build();
  return cachedReader(["sharh-sequence", bookId], build);
}
