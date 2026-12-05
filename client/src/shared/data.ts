import { readerBodyTags, cleanFlushPath, flushContentTags } from "../../../shared/reader-body-tags";
import { query } from "@solidjs/router";
import { logFailure } from "../../../server/logFailure";
import { apiOrigin } from "./api-origin";
import Dexie, { type Table } from "dexie";
import { queryOriginHeaders } from "./query-origin";
import { getRequestEvent, isServer } from "solid-js/web";
export type Row = Record<string, any>;
const readerFreshMs = 5 * 60_000;
const readerRevision = 9;
type Cached = { etag?: string; readerRevision?: number; key: string; data: Row; used: number; expires: number };
class Library extends Dexie {
  pages!: Table<Cached, string>;
  notes!: Table<Row, [string, string]>;
  notebookStarts!: Table<{owner: string}, string>;
  reviews!: Table<Row, string>;
  constructor() {
    super("islamdb-study");
    this.version(1).stores({
      pages: "key,used",
      notes: "[owner+source_key],owner",
      reviews: "attempt_token,owner",
    });
    this.version(2).stores({ notebookStarts: "owner" });
  }
}
export const db = new Library();
export const sessionKey = "islamdb-session";
export function auth() {
  if (isServer) return null;
  const saved = localStorage.getItem(sessionKey);
  const legacy = sessionStorage.getItem(sessionKey);
  if (legacy !== null) {
    if (saved === null) localStorage.setItem(sessionKey, legacy);
    sessionStorage.removeItem(sessionKey);
  }
  return JSON.parse(saved ?? legacy ?? "null") as {
    uid: string;
    token: string;
    admin?: boolean;
  } | null;
}
// The edge must verify the bearer session before granting the admin rate limit.
export function accountHeaders(session: NonNullable<ReturnType<typeof auth>>): Record<string, string> {
  const headers: Record<string, string> = { Authorization: "Bearer " + session.token };
  if (session.admin === true) headers["X-IslamDB-Admin"] = "1";
  return headers;
}

export async function fetchApi(path: string, method = "GET", body?: unknown, options?: Pick<RequestInit, "cache" | "headers">) {
  if (!path.startsWith("/") || path.startsWith("//"))
    throw Error("Invalid API path");
  const headers = new Headers(options?.headers);
  if (isServer) {
    if (getRequestEvent()?.nativeEvent.context.flushPaths && method === "GET") headers.set("x-reader-cache-trace", "1");
    for (const [name, value] of Object.entries(queryOriginHeaders(getRequestEvent()?.request)))
      headers.set(name, value);
  }
  const session = !isServer && auth();
  if (session && !headers.has("Authorization")) {
    for (const [name, value] of Object.entries(accountHeaders(session))) headers.set(name, value);
  }
  if (session && method === "GET" && localStorage.getItem("hadithdb_edit_mode") === "1" && publicReaderPath(path))
    headers.set("x-islamdb-reader-fresh", "1");
  const binary = body instanceof Blob;
  if (body !== undefined) headers.set("Content-Type", binary ? "application/octet-stream" : "application/json");
  const origin = isServer
    ? apiOrigin()
    : "";
  const pending = fetch(origin + "/api/v1" + path, {
    cache: options?.cache ?? (!isServer && localStorage.getItem("hadithdb_edit_mode") === "1" ? "no-store" : undefined),
    method,
    headers,
    body: binary ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  if (!isServer) return pending;
  try {
    const result = await pending;
    const event = getRequestEvent();
    if (event && !result.ok && result.status !== 304) event.nativeEvent.context.readerDataFailed = true;
    return result;
  } catch (error) {
    const event = getRequestEvent();
    if (event) event.nativeEvent.context.readerDataFailed = true;
    logFailure("Reader could not reach the API", error, { method });
    throw error;
  }
}
export async function request(path: string, method = "GET", body?: unknown, options?: Pick<RequestInit, "cache" | "headers">) {
  const res = await fetchApi(path, method, body, options);
  const cache = res.headers.get("cache-control") || "";
  const etag = res.headers.get("etag") ?? undefined;
  if (res.status === 304) return { data: undefined, cache, etag, notModified: true };
  const data = await res.json();
  if (isServer && res.ok) {
    const tags = getRequestEvent()?.nativeEvent.context.readerBodyTags as Set<string> | undefined;
    if (tags && cache.includes("public")) {
      const paths = getRequestEvent()?.nativeEvent.context.flushPaths as Set<string> | undefined;
      for (const tag of paths ? flushContentTags(path, data) : readerBodyTags(data)) tags.add(tag);
      if (paths) {
        paths.add(cleanFlushPath(path));
        for (const key of (res.headers.get("x-reader-cache-keys") || "").split(",").filter(Boolean)) tags.add("key:" + key);
      }
    }
  }
  if (!res.ok)
    throw Object.assign(Error(data.error || data.message || "Request failed"), {
      status: res.status,
    });
  return { data, cache, etag, notModified: false };
}
export async function json(path: string, method = "GET", body?: unknown) {
  if (method === "GET" && body === undefined && publicReaderPath(path)) return load(path);
  return (await request(path, method, body)).data;
}
function missingVirtualSource(data?: Row) {
  if (!data?.book?.virtual) return false;
  const missing = (item: Row) => item.virtualId != null && !item.sourceAlias;
  return (data.item && missing(data.item)) || data.items?.some(missing);
}
function publicReaderPath(path: string) {
  const [name, search] = path.split("?", 2);
  if (!/^\/[a-zA-Z0-9_:,./-]+$/.test(name) || name.includes("//") || /(?:^|\/)\.{1,2}(?:\/|$)/.test(name) || new URLSearchParams(search).has("q")) return false;
  if (name.startsWith("/pages/"))
    return !/^\/pages\/(community|blog|settings|bookmarks|notebook|quran\/(review|settings))(?:\/|$)/.test(name);
  return /^\/(?:reader\/(?:hadith|sharh)\/[^/]+\/outline(?:\/[^/]+)?|reader\/quran\/(?:study-outline|study-words|page-data|page-batch|page-outlines|page-for-ref|contents|navigation)(?:\/.*)?|catalog\/[^/]+)$/.test(name);
}

const navigationData = query((path: string) => readPage(path), "public-reader");
export const readerQueryKey = navigationData.key;

export const flushBrowserReads = new Set<string>();
export function load(path: string): Promise<Row> {
  path = cleanFlushPath(path);
  if (!isServer && new URLSearchParams(location.search).has("flush") && publicReaderPath(path))
    flushBrowserReads.add(path);
  if (!publicReaderPath(path)) return readPage(path);
  if (isServer) {
    // createResource serializes its value for hydration. Reuse the same promise
    // inside this render without serializing another copy under a router key.
    const event = getRequestEvent();
    if (!event) return readPage(path);
    const reads: Map<string, Promise<Row>> = event.locals.publicReaderReads ??= new Map();
    const pending = reads.get(path);
    if (pending) return pending;
    const result = readPage(path).catch(error => { reads.delete(path); throw error; });
    reads.set(path, result);
    return result;
  }
  if (localStorage.getItem("hadithdb_edit_mode") === "1") return readPage(path);
  return navigationData(path).catch(error => {
    query.delete(navigationData.keyFor(path));
    throw error;
  });
}

async function readPage(path: string): Promise<Row> {
  const sharedRead = publicReaderPath(path);
  const cacheable = !isServer && localStorage.getItem("hadithdb_edit_mode") !== "1" &&
    (sharedRead || path.startsWith("/reader/quran/tajwid/"));
  const cached = cacheable
    ? await db.pages.get(path).catch(() => undefined)
    : undefined;
  // Share cards need the original book name and the portable Arabic Quran text.
  const bookReader = path.startsWith("/reader/hadith/") ||
    cached?.data.book?.type === "sirah" ||
    cached?.data.book?.type === "hadith" || /^\/pages\/quran:\d/.test(path);
  const tafsirPassage = /^\/pages\/quran\/tafsir\/[^/]+\/(?:quran:|\d)/.test(path);
  const currentTafsir = !tafsirPassage || (cached?.data.tafsirReader && cached.data.verses?.every((v: Row) => "body_ar_alt" in v)) || cached?.data.canonicalHref && !cached?.data.items;
  const currentShape = !missingVirtualSource(cached?.data) && (!path.startsWith("/pages/sharh/") || !!cached?.data.navigation) &&
    (!/^\/pages\/quran\/page\/\d+/.test(path) || cached?.data.words?.[0]?.passageTone != null);
  const current = currentTafsir && currentShape && cached &&
    (!(bookReader || tafsirPassage || path.startsWith("/pages/sharh/")) ||
      (cached.readerRevision ?? 0) >= (cached.data.book?.virtual ? 8 : 7));
  const reuse = async (validated = false) => {
    const now = Date.now();
    await db.pages.update(path, validated
      ? { used: now, expires: now + readerFreshMs, readerRevision }
      : { used: now }).catch(() => {});
    return cached!.data;
  };
  if (current && (!sharedRead || cached.readerRevision === readerRevision) && cached.expires > Date.now()) return reuse();
  let response;
  try {
    // IndexedDB supplies the offline copy. Validate it without storing a second
    // HTTP-cache payload or rewriting the document when its ETag still matches.
    const options: Pick<RequestInit, "cache" | "headers"> | undefined = sharedRead && cacheable
      ? { cache: "no-store", headers: current && cached.etag
        ? { "If-None-Match": cached.etag, "Cache-Control": "max-age=0" } : undefined }
      : undefined;
    response = await request(path, "GET", undefined, options);
    if (response.notModified && current) return reuse(true);
    // The browser HTTP cache can outlive the IndexedDB reader revision.
    if (!isServer && missingVirtualSource(response.data))
      response = await request(path, "GET", undefined, { cache: "reload" });
  } catch (error) {
    if (current && error instanceof TypeError && !(cached.data.book?.type === "sirah" && cached.data.item && !cached.data.readingPage)) return cached.data;
    throw error;
  }
  if (cacheable && response.cache.includes("public"))
    await db
      .transaction("rw", db.pages, async () => {
        const now = Date.now();
        await db.pages.put({
          key: path,
          readerRevision,
          etag: response.etag,
          data: response.data,
          used: now,
          expires: now + (sharedRead ? readerFreshMs : 86400000),
        });
        const extra = (await db.pages.count()) - 5000;
        if (extra > 0) await db.pages.orderBy("used").limit(extra).delete();
      })
      .catch(() => {});
  return response.data;
}
