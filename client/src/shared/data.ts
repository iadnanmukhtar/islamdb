import { readerCachePolicy } from "../../../shared/reader-cache-policy";
import { catalogPath } from "../features/library/collections";
import { sunnahDay } from "../../../shared/sunnah-day";
import { browserStorage, readerEditMode } from "./browser-storage";
import { queryLogUrl } from "../../../server/http/queryUrl";
import { readerApiPath } from "./api-path";
import { canonicalTocRevision } from "../../../shared/hadith-toc/revision";
import { readerBodyTags, cleanFlushPath, flushContentTags } from "../../../shared/reader-body-tags";
import { query } from "@solidjs/router";
import { logFailure } from "../../../server/logFailure";
import { apiOrigin } from "./api-origin";
import Dexie, { type Table } from "dexie";
import { queryOriginHeaders } from "./query-origin";
import { getRequestEvent, isServer } from "solid-js/web";
export type Row = Record<string, any>;
const readerFreshMs = readerCachePolicy.browser.revalidateAfterMinutes * 60_000;
const readerRevision = 12;
type Retention = "lru" | "static" | "daily";
type Cached = { retention?: Retention; day?: number; etag?: string; readerRevision?: number; key: string; data: Row; used: number; expires: number };
class Library extends Dexie {
  pages!: Table<Cached, string>;
  pageEpoch!: Table<{id: string; revision: number}, string>;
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
    this.version(3).stores({ pageEpoch: "id" });
    this.version(4).stores({ pages: "key,used,[retention+used],retention" }).upgrade(tx =>
      tx.table("pages").toCollection().modify({retention: "lru"}));
  }
}
export const db = new Library();
// Fence requests that were already in flight (including in another tab) when
// an edit or explicit flush removed their entries.
async function pageRevision() {
  return (await db.pageEpoch.get("pages"))?.revision ?? 0;
}

export async function invalidateBrowserPages(tags?: readonly string[], paths: ReadonlySet<string> = new Set()) {
  const affected = new Set(tags);
  if (tags?.some(tag => tag.startsWith("heading:"))) affected.add("reader:introductions");
  await db.transaction("rw", db.pages, db.pageEpoch, async () => {
    await db.pageEpoch.put({id: "pages", revision: await pageRevision() + 1});
    if (tags === undefined) await db.pages.clear();
    else await db.pages.filter(row => paths.has(row.key) ||
      readerBodyTags(row.data).some(tag => affected.has(tag))).delete();
  });
}

export const sessionKey = "islamdb-session";
export function auth() {
  if (isServer) return null;
  const persistent = browserStorage("localStorage");
  const tab = browserStorage("sessionStorage");
  const saved = persistent?.getItem(sessionKey);
  const legacy = tab?.getItem(sessionKey);
  if (legacy != null && persistent) {
    if (saved === null) persistent.setItem(sessionKey, legacy);
    tab?.removeItem(sessionKey);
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

export class ReaderPageNetworkError extends TypeError {
  constructor(cause: TypeError) {
    super("The reader couldn’t load this page.", { cause });
  }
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
  if (session && method === "GET" && !headers.has("x-reader-cache-trace") && readerEditMode() && (publicReaderPath(path) || /^\/reader\/hadith\/[^/]+\/similar\//.test(path)))
    headers.set("x-islamdb-reader-fresh", "1");
  const binary = body instanceof Blob;
  if (body !== undefined) headers.set("Content-Type", binary ? "application/octet-stream" : "application/json");
  const url = isServer ? apiOrigin() + "/api/v1" + path : readerApiPath(path);
  const pending = fetch(url, {
    cache: options?.cache ?? (!isServer && readerEditMode() ? "no-store" : undefined),
    method,
    headers,
    body: binary ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  if (!isServer) return pending.catch(error => {
    if (path.startsWith("/pages/") && error instanceof TypeError) {
      const endpoint = queryLogUrl(url.split("?")[0]);
      console.error("Reader page request failed before an HTTP response was available to the browser.", {
        method, endpoint: window.location.origin + endpoint, page: queryLogUrl(window.location.pathname),
        online: navigator.onLine,
      });
      throw new ReaderPageNetworkError(error);
    }
    throw error;
  });
  try {
    const result = await pending;
    const event = getRequestEvent();
    if (event && !result.ok && result.status !== 304) event.nativeEvent.context.readerDataFailed = true;
    return result;
  } catch (error) {
    const event = getRequestEvent();
    if (event) event.nativeEvent.context.readerDataFailed = true;
    logFailure("Reader could not reach the API", error, { method });
    if (path.startsWith("/pages/") && error instanceof TypeError) throw new ReaderPageNetworkError(error);
    throw error;
  }
}
export async function request(path: string, method = "GET", body?: unknown, options?: Pick<RequestInit, "cache" | "headers">) {
  const res = await fetchApi(path, method, body, options);
  const cache = res.headers.get("cache-control") || "";
  const policy = res.headers.get("x-reader-retention");
  const retention: Retention = policy === "static" || policy === "daily" ? policy : "lru";
  const etag = res.headers.get("etag") ?? undefined;
  if (res.status === 304) return { data: undefined, cache, retention, etag, notModified: true };
  if (res.status === 204) return { data: null, cache, retention, etag, notModified: false };
  const data = await res.json().catch(error => {
    const event = isServer && getRequestEvent();
    if (event) event.nativeEvent.context.readerDataFailed = true;
    throw error;
  });
  if (isServer && res.ok) {
    const context = getRequestEvent()?.nativeEvent.context;
    if (context && cache.includes("public") && data?.book) {
      const prefix = data.book.type === "trans" ? "/quran/" : ["hadith", "sirah"].includes(data.book.type) ? "/" : undefined;
      if (prefix && path === "/pages" + prefix + data.book.alias) context.publicBookRoot = prefix + data.book.alias;
    }
    if (context && (retention === "static" || retention === "daily") && publicReaderPath(path))
      (context.staticReaderPaths ??= new Set<string>()).add(path);
    const tags = context?.readerBodyTags as Set<string> | undefined;
    if (tags && cache.includes("public")) {
      const paths = context?.flushPaths as Set<string> | undefined;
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
  return { data, cache, retention, etag, notModified: false };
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
  if (name.startsWith("/pages/index/")) return false;
  if (path === "/sunnah" || name === "/library/shelves" || name === "/library/quran" || /^\/books\/[\w-]+\/canonical-toc(?:\/(?:outline|headings|reader-outline)(?:\/[\w-]+)?)?$/.test(name)) return true;
  if (name.startsWith("/pages/"))
    return !/^\/pages\/(community|blog|settings|bookmarks|notebook|quran\/(review|settings))(?:\/|$)/.test(name);
  return /^\/(?:reader\/(?:hadith|sharh)\/[^/]+\/outline(?:\/[^/]+)?|reader\/quran\/(?:drawer|settings\/(?:translations|tafsirs)|study-outline|study-words|page-data|page-batch|page-outlines|page-for-ref|contents|navigation)(?:\/.*)?|catalog\/[^/]+)$/.test(name);
}

const navigationData = query((path: string) => readPage(path), "public-reader");
export const readerQueryKey = navigationData.key;

export const flushBrowserReads = new Set<string>();
export function load(path: string): Promise<Row> {
  path = cleanFlushPath(path);
  // The router can preserve an encoded colon and query parameters from a shared link.
  const queryStart = path.indexOf("?");
  const pathname = queryStart < 0 ? path : path.slice(0, queryStart);
  const reference = pathname.replace(/%3a/gi, ":").replace(/\/$/, "");
  if (/^\/pages\/(?!quran:|passage:)[^/:]+:[^/:]+$/.test(reference)) {
    const query = new URLSearchParams(queryStart < 0 ? "" : path.slice(queryStart + 1));
    query.set("similar", "defer");
    path = reference + "?" + query;
  }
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
  if (readerEditMode() || path === "/sunnah") return readPage(path);
  return navigationData(path).catch(error => {
    query.delete(navigationData.keyFor(path));
    throw error;
  });
}

async function readPage(path: string): Promise<Row> {
  const sharedRead = publicReaderPath(path);
  const cacheable = !isServer && !readerEditMode() &&
    (sharedRead || path.startsWith("/reader/quran/tajwid/"));
  const revision = cacheable ? await pageRevision().catch(() => undefined) : undefined;
  const cached = revision !== undefined ? await db.pages.get(path).catch(() => undefined) : undefined;
  // Share cards need the original book name and the portable Arabic Quran text.
  const bookReader = path.startsWith("/reader/hadith/") ||
    cached?.data.book?.type === "sirah" ||
    cached?.data.book?.type === "hadith" || /^\/pages\/quran:\d/.test(path);
  const tafsirPassage = /^\/pages\/quran\/tafsir\/[^/]+\/(?:quran:|\d)/.test(path);
  const currentTafsir = !tafsirPassage || (cached?.data.tafsirReader && cached.data.verses?.every((v: Row) => "body_ar_alt" in v)) || cached?.data.canonicalHref && !cached?.data.items;
  const currentShape = (!cached?.data.trail || cached.data.canonicalTocRevision === canonicalTocRevision) &&
    !cached?.data.similar?.some((entry: Row) => !Array.isArray(entry.originalSections)) &&
    !missingVirtualSource(cached?.data) && (!path.startsWith("/pages/sharh/") || !!cached?.data.navigation) &&
    (!/^\/pages\/quran\/page\/\d+/.test(path) || cached?.data.words?.[0]?.passageTone != null);
  const current = currentTafsir && currentShape && cached &&
    (!(bookReader || tafsirPassage || path.startsWith("/pages/sharh/")) ||
      (cached.readerRevision ?? 0) >= (cached.data.book?.virtual ? 8 : 7));
  async function forgetCachedResponse() {
    if (!cached) return;
    await db.transaction("rw", db.pages, db.pageEpoch, async () => {
      if (await pageRevision() === revision && (await db.pages.get(path))?.etag === cached.etag)
        await db.pages.delete(path);
    }).catch(() => {});
  }
  const reuse = async (validated = false, retention = cached?.retention) => {
    const now = Date.now();
    if (!validated && now - cached!.used < readerFreshMs) return cached!.data;
    await db.transaction("rw", db.pages, db.pageEpoch, async () => {
      if (await pageRevision() !== revision) return;
      if (validated && (await db.pages.get(path))?.etag !== cached?.etag) return;
      await db.pages.update(path, validated
        ? { used: now, expires: now + readerFreshMs, readerRevision, retention, day: path === "/sunnah" || retention === "daily" ? sunnahDay() : undefined }
        : { used: now });
    }).catch(() => {});
    return cached!.data;
  };
  if (current && (!sharedRead || cached.readerRevision === readerRevision) && cached.expires > Date.now() && ((path !== "/sunnah" && cached.retention !== "daily") || cached.day === sunnahDay())) return reuse();
  let response;
  try {
    // IndexedDB supplies the offline copy. Validate it without storing a second
    // HTTP-cache payload or rewriting the document when its ETag still matches.
    const options: Pick<RequestInit, "cache" | "headers"> | undefined = sharedRead && cacheable
      ? { cache: "no-store", headers: current && cached.etag
        ? { "If-None-Match": cached.etag, "Cache-Control": "max-age=0" } : undefined }
      : undefined;
    response = await request(path, "GET", undefined, options);
    if (response.notModified && current) return reuse(true, response.retention);
    // The browser HTTP cache can outlive the IndexedDB reader revision.
    if (!isServer && missingVirtualSource(response.data))
      response = await request(path, "GET", undefined, { cache: "reload" });
  } catch (error) {
    if (error && typeof error === "object" && "status" in error && (error.status === 404 || error.status === 410))
      await forgetCachedResponse();
    if (current && (path !== "/sunnah" || cached.day === sunnahDay()) && error instanceof TypeError && !(cached.data.book?.type === "sirah" && cached.data.item && !cached.data.readingPage)) return cached.data;
    throw error;
  }
  if (response.data == null) await forgetCachedResponse();
  if (revision !== undefined && response.data != null && response.cache.includes("public"))
    await db
      .transaction("rw", db.pages, db.pageEpoch, async () => {
        if (await pageRevision() !== revision) return;
        const now = Date.now();
        await db.pages.put({
          key: path,
          retention: response.retention,
          day: path === "/sunnah" ? response.data.day : response.retention === "daily" ? sunnahDay() : undefined,
          readerRevision,
          etag: response.etag,
          data: response.data,
          used: now,
          expires: now + (sharedRead ? readerFreshMs : readerCachePolicy.browser.tajwidFreshHours * 3600_000),
        });
        const selectedPath = path === "/sunnah" ? "/pages/" + response.data.alias + ":" + response.data.num : undefined;
        await db.pages.where("retention").equals("daily").filter(row =>
          row.day !== sunnahDay() || !!selectedPath && row.key !== "/sunnah" && row.key.split("?")[0] !== selectedPath
        ).modify({ retention: "lru" });
        const bounded = db.pages.where("[retention+used]").between(["lru", 0], ["lru", Infinity]);
        const extra = await bounded.count() - readerCachePolicy.buckets.lru.browserMaxEntries;
        if (extra > 0) await bounded.limit(extra).delete();
      })
      .catch(() => {});
  return response.data;
}

// Install the small navigation and catalog datasets even before their first menu opens.
// Pages and full book outlines are added as readers visit them.
export async function warmStaticReader(paths: string[]) {
  if (readerEditMode()) return;
  for (const path of paths) {
    if (publicReaderPath(path)) await load(path).catch(() => {});
  }
  if (!navigator.onLine) return;
  const references = [...readerCachePolicy.browser.warmPaths, ...readerCachePolicy.browser.warmCatalogs.map(catalogPath)]
    .filter(publicReaderPath);
  // Check just the primary keys in one transaction, without reading the cached bodies.
  const stored = await db.pages.where("key").anyOf(references).primaryKeys().catch(() => undefined);
  if (!stored) return;
  const present = new Set(stored);
  for (const path of references) {
    if (!navigator.onLine) break;
    if (!present.has(path)) await load(path).catch(() => {});
  }
}
