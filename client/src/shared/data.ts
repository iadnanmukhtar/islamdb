import { khattabAlias, translationCollection } from "../../../shared/quran-translation";
import { standaloneHistoryAlias } from "../../../shared/book-path";
import { dictionaryResource, dictionaryRevision } from "../../../shared/dictionary-key";
import { readerCachePolicy } from "../../../shared/reader-cache-policy";
import { isLocalReverseTafsir } from "../../../shared/tafsir-order";
import { catalogPath } from "../features/library/collections";
import { sunnahDay } from "../../../shared/sunnah-day";
import { browserStorage, readerEditMode } from "./browser-storage";
import { queryLogUrl } from "../../../server/http/queryUrl";
import { publicReaderJson, readerApiKey, readerApiPath } from "./api-path";
import { readerResponseTags, cleanFlushPath, flushContentTags } from "../../../shared/reader-body-tags";
import { query } from "@solidjs/router";
import { logFailure } from "../../../server/logFailure";
import { apiOrigin } from "./api-origin";
import Dexie, { type Table } from "dexie";
import { queryOriginHeaders } from "./query-origin";
import { getRequestEvent, isServer } from "solid-js/web";
export type Row = Record<string, any>;
const readerFreshMs = readerCachePolicy.browser.revalidateAfterMinutes * 60_000;
declare const __READER_POLICY_REVISION__: string;
const readerRevision = "14-" + __READER_POLICY_REVISION__;
type Retention = "lru" | "static" | "daily";
type Cached = { contentPolicy?: string; retention?: Retention; day?: number; etag?: string; readerRevision?: string | number; key: string; data: Row; used: number; expires: number };
class Library extends Dexie {
  pages!: Table<Cached, string>;
  pageEpoch!: Table<{id: string; revision: number}, string>;
  notes!: Table<Row, [string, string]>;
  noteHistory!: Table<Row, number>;
  notebookStarts!: Table<{owner: string}, string>;
  reviews!: Table<Row, string>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({
      pages: "key,used",
      notes: "[owner+source_key],owner",
      reviews: "attempt_token,owner",
    });
    this.version(2).stores({ notebookStarts: "owner" });
    this.version(3).stores({ pageEpoch: "id" });
    this.version(4).stores({ pages: "key,used,[retention+used],retention" }).upgrade(tx =>
      tx.table("pages").toCollection().modify({retention: "lru"}));
    this.version(5).stores({}).upgrade(tx => tx.table("pages").clear());
    this.version(6).stores({ pages: "key,used,[retention+used],retention,contentPolicy" });
    this.version(7).stores({ noteHistory: "++id,[owner+source_key]" });
  }
}
const previousLibraryName = "islamdb-study";
export const db = new Library("islamdb");

// Ready gates normal reads and writes until the cross-database copy commits.
// A failed or interrupted copy runs again on the next open.
db.on("ready", async destination => {
  if (!await Dexie.exists(previousLibraryName)) return;
  const source = new Library(previousLibraryName);
  const marker = "migrated:" + previousLibraryName;
  // An exclusive upgrade asks older reader tabs to close their connections.
  source.version(8).stores({});
  try {
    await source.open();
    await destination.transaction("rw", destination.tables, async tx => {
      const epochs = tx.table("pageEpoch");
      if (await epochs.get(marker)) return;
      for (const table of source.tables) {
        const target = tx.table(table.name);
        const keys = await Dexie.waitFor(Dexie.ignoreTransaction(() => table.toCollection().primaryKeys()));
        for (let start = 0; start < keys.length; start += 64) {
          const batch = keys.slice(start, start + 64);
          const existing = await target.bulkGet(batch);
          const missing = batch.filter((_, i) => existing[i] === undefined);
          if (!missing.length) continue;
          const rows = await Dexie.waitFor(Dexie.ignoreTransaction(() => table.bulkGet(missing)));
          await target.bulkAdd(rows);
        }
      }
      await epochs.put({id: marker, revision: 1});
    });
  } finally {
    source.close();
  }
  await Dexie.delete(previousLibraryName);
});
// Fence requests that were already in flight (including in another tab) when
// an edit or explicit flush removed their entries.
async function pageRevision() {
  return (await db.pageEpoch.get("pages"))?.revision ?? 0;
}

export async function invalidateBrowserPages(tags?: readonly string[], paths: ReadonlySet<string> = new Set()) {
  const affected = new Set(tags?.filter(tag => !tag.startsWith("key:")));
  await db.transaction("rw", db.pages, db.pageEpoch, async () => {
    await db.pageEpoch.put({id: "pages", revision: await pageRevision() + 1});
    if (tags === undefined) await db.pages.clear();
    else if (!affected.size) await db.pages.bulkDelete([...paths]);
    else await db.pages.filter(row => paths.has(row.key) ||
      readerResponseTags(row.key, row.data).some(tag => affected.has(tag))).delete();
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

let activeReaderRefreshes = 0;
export async function refreshBrowserReads(refresh: () => Promise<void>) {
  activeReaderRefreshes++;
  try {
    await refresh();
  } finally {
    activeReaderRefreshes--;
  }
}

// During a development API restart, keep server-rendered reads alive until
// the local listener returns. Never replay a write or an HTTP error response.
async function readDuringRestart(url: string, init: RequestInit) {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (!(error instanceof TypeError) ||
          (error.cause as NodeJS.ErrnoException)?.code !== "ECONNREFUSED" ||
          Date.now() >= deadline) throw error;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
}

function privateTranslationRead(path: string) {
  return path.toLowerCase().includes(khattabAlias) || (translationCollection(path) && !!auth());
}

type ApiOptions = Pick<RequestInit, "cache" | "headers" | "keepalive">;
export async function fetchApi(path: string, method = "GET", body?: unknown, options?: ApiOptions) {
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
  const url = (isServer ? apiOrigin() : "") + readerApiPath(path);
  const init: RequestInit = {
    keepalive: options?.keepalive,
    cache: options?.cache ?? (!isServer && (readerEditMode() || privateTranslationRead(path)) ? "no-store" :
      activeReaderRefreshes && method === "GET" ? "reload" : translationCollection(path) ? "no-cache" : undefined),
    method,
    headers,
    body: binary ? body : body === undefined ? undefined : JSON.stringify(body),
  };
  const pending = isServer && import.meta.env.DEV && method === "GET" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)
    ? readDuringRestart(url, init) : fetch(url, init);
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
export async function request(path: string, method = "GET", body?: unknown, options?: ApiOptions) {
  const res = await fetchApi(path, method, body, options);
  const cache = res.headers.get("cache-control") || "";
  const policy = res.headers.get("x-reader-retention");
  const retention: Retention = policy === "static" || policy === "daily" ? policy : "lru";
  if (!isServer && method === "GET" && policy === "lru" && res.ok && new URLSearchParams(location.search).has("flush"))
    flushBrowserReads.add(cleanFlushPath(path));
  const contentPolicy = res.headers.get("x-reader-content") ?? undefined;
  const etag = res.headers.get("etag") ?? undefined;
  if (res.status === 304) return { data: undefined, cache, retention, contentPolicy, etag, notModified: true };
  if (res.status === 204) return { data: null, cache, retention, contentPolicy, etag, notModified: false };
  const payload = isServer && res.ok && method === "GET" ? publicReaderJson(res, path) : res.json();
  const data = await payload.catch(error => {
    const event = isServer && getRequestEvent();
    if (event) event.nativeEvent.context.readerDataFailed = true;
    if (!res.ok) throw Object.assign(Error(res.statusText || "Request failed"), {status: res.status});
    throw error;
  });
  if (isServer && res.ok) {
    const context = getRequestEvent()?.nativeEvent.context;
    if (context && (policy || cache.includes("public")) && data?.book) {
      const prefix = data.book.type === "trans" ? "/quran/" : ["hadith", "sirah"].includes(data.book.type) ? "/" : undefined;
      if (prefix && path === "/pages" + prefix + data.book.alias) context.publicBookRoot = prefix + data.book.alias;
    }
    if (context && (retention === "static" || retention === "daily") && publicReaderPath(path))
      (context.staticReaderPaths ??= new Set<string>()).add(path);
    const tags = context?.readerBodyTags as Set<string> | undefined;
    if (tags && (policy || cache.includes("public"))) {
      const paths = context?.flushPaths as Set<string> | undefined;
      for (const tag of paths ? flushContentTags(path, data) : readerResponseTags(path, data)) tags.add(tag);
      if (paths) {
        const cleanPath = cleanFlushPath(path);
        paths.add(cleanPath);
        if (policy === "lru") context?.temporaryFlushPaths?.add(cleanPath);
        for (const key of (res.headers.get("x-reader-cache-keys") || "").split(",").filter(Boolean)) tags.add("key:" + key);
      }
    }
  }
  if (!res.ok)
    throw Object.assign(Error(data?.error || data?.message || "Request failed"), {
      status: res.status,
    });
  return { data, cache, retention, contentPolicy, etag, notModified: false };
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
// Revalidate just the older responses that predate book-aware navigation.
function missingBookNavigation(path: string, data?: Row) {
  if (path === "/reader/quran/contents") return !Array.isArray(data?.introductions) ||
    !data?.manzil?.length || data.manzil.some((row: Row) => !row.editingId);
  if (path.startsWith("/reader/quran/drawer")) return data?.manzil?.some((row: Row) => !row.title_en);
  if (data?.canonicalHref?.includes("/introduction#article-")) return true;
  if (!data?.book) return false;
  if (data.book.alias === standaloneHistoryAlias && data.item && !data.readingPage?.passageHref) return true;
  const introduction = /\/introduction(?:\/\d+)?$/.test(path.split("?", 1)[0]);
  if (introduction && data.items?.some((row: Row) => !("sourceH2" in row))) return true;
  if (data.introductions?.some((row: Row, i: number) => row.h2 !== i + 1)) return true;
  if (data.book.type === "sharh") {
    if (path.startsWith("/reader/sharh/") && !Array.isArray(data.introductions)) return true;
    if (data.navigation && !("prev" in data.navigation)) return true;
  }
  if (data.book.type === "hadith") {
    if (data.heading && ["previous", "next"].some(key =>
      data[key]?.endsWith("/introduction") && data[key + "Title"] !== "Introduction")) return true;
    if (data.heading || introduction)
      if (data.items?.some((item: Row) => !Array.isArray(item.explanations))) return true;
    if (data.item && data.explanations?.some((entry: Row) => entry.sourceBookId && !("authorShortName_en" in entry))) return true;
  }
  if (data.ranges) return data.book.surah_dir == null;
  if (data.tafsirReader && isLocalReverseTafsir(data.book))
    return data.sections?.some((heading: Row) => !heading.href);
  if (introduction && path.startsWith("/pages/quran/tafsir/")) return !data.tafsirIntroduction;
  return data.book.type === "hadith" && data.heading?.level === 2 &&
    Number(data.heading.h1) === 0 && data.heading.bookArticle == null;
}
function publicReaderPath(path: string) {
  const [name, search] = path.split("?", 2);
  if (!/^\/[a-zA-Z0-9_:,./-]+$/.test(name) || name.includes("//") || /(?:^|\/)\.{1,2}(?:\/|$)/.test(name) || new URLSearchParams(search).has("q")) return false;
  if (name.startsWith("/pages/index/") || new URLSearchParams(search).has("flush")) return false;
  if (name === "/hadith-toc" || name.startsWith("/reader/shell/") || name.startsWith("/proxy/quran-audio/") || name === "/search/filters" || name === "/library/articles" || name === "/blog/archive/cards" || /^\/reader\/quran\/(?:script|text|audio|reciters)(?:\/|$)/.test(name)) return true;
  if (path === "/sunnah" || name === "/library/shelves" || name === "/library/quran" || /^\/books\/[\w-]+\/canonical-toc(?:\/(?:outline|headings|reader-outline|topic)(?:\/[\w-]+)?)?$/.test(name)) return true;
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
  if (privateTranslationRead(path) || readerEditMode() || path === "/sunnah" || path === "/library/articles" || path.startsWith("/blog/archive/cards")) return readPage(path);
  return navigationData(path).catch(error => {
    query.delete(navigationData.keyFor(path));
    throw error;
  });
}

async function readPage(path: string): Promise<Row> {
  const sharedRead = publicReaderPath(path);
  const cacheable = !isServer && !privateTranslationRead(path) && !readerEditMode() && sharedRead;
  const revision = cacheable ? await pageRevision().catch(() => undefined) : undefined;
  const cached = revision !== undefined ? await db.pages.get(path).catch(() => undefined) : undefined;
  const expectedRevision = dictionaryResource(path) ? readerRevision + dictionaryRevision :
    translationCollection(path) ? readerRevision + "-guest-translations-v2" : readerRevision;
  const current = cached?.readerRevision === expectedRevision &&
    (cached.retention === "static" || cached.retention === "daily" && cached.day === sunnahDay());
  async function forgetCachedResponse() {
    if (!cached) return;
    await db.transaction("rw", db.pages, db.pageEpoch, async () => {
      if (await pageRevision() === revision && (await db.pages.get(path))?.etag === cached.etag)
        await db.pages.delete(path);
    }).catch(() => {});
  }
  const publicationList = path === "/library/articles" || path.startsWith("/blog/archive/cards");
  if (current && cached.contentPolicy && !publicationList && cached.expires > Date.now() &&
      !missingBookNavigation(path, cached.data)) return cached.data;
  let response: Awaited<ReturnType<typeof request>>;
  try {
    // Validate a durable IndexedDB copy explicitly. Other reads use HTTP freshness
    // so temporary responses can expire in the browser's own cache.
    const options: Pick<RequestInit, "cache" | "headers"> | undefined = current && cached.etag
      ? { cache: "no-store", headers: { "If-None-Match": cached.etag, "Cache-Control": "max-age=0" } }
      : dictionaryResource(path) ? {cache: "no-store"} : undefined;
    response = await request(path, "GET", undefined, options);
    if (response.notModified && current && response.retention !== "lru" && !response.cache.includes("no-store")) {
      await db.transaction("rw", db.pages, db.pageEpoch, async () => {
        if (await pageRevision() === revision && (await db.pages.get(path))?.etag === cached.etag)
          await db.pages.update(path, {contentPolicy: response.contentPolicy, retention: response.retention, expires: Date.now() + readerFreshMs, used: Date.now()});
      }).catch(() => {});
      return cached.data;
    }
    // A validator can confirm the same bytes while withdrawing permission to store them.
    if (response.notModified) {
      if (current) response = {...response, data: cached.data};
      else response = await request(path, "GET", undefined, {cache: "no-store"});
    }
    // The browser HTTP cache can outlive the IndexedDB reader revision.
    if (!isServer && (missingVirtualSource(response.data) || missingBookNavigation(path, response.data)))
      response = await request(path, "GET", undefined, { cache: "reload" });
  } catch (error) {
    if (error && typeof error === "object" && "status" in error && typeof error.status === "number" && [401, 403, 404, 410].includes(error.status))
      await forgetCachedResponse();
    if (current && error instanceof TypeError) return cached.data;
    throw error;
  }
  const retain = response.data != null && response.retention !== "lru" && !response.cache.includes("no-store");
  if (!retain) {
    if (!isServer) query.delete(navigationData.keyFor(path));
    await forgetCachedResponse();
  } else if (revision !== undefined)
    await db
      .transaction("rw", db.pages, db.pageEpoch, async () => {
        if (await pageRevision() !== revision) return;
        const now = Date.now();
        await db.pages.put({
          key: path,
          contentPolicy: response.contentPolicy,
          retention: response.retention,
          day: path === "/sunnah" ? response.data.day : response.retention === "daily" ? sunnahDay() : undefined,
          readerRevision: expectedRevision,
          etag: response.etag,
          data: response.data,
          used: now,
          expires: now + readerFreshMs,
        });
        if (path === "/sunnah")
          await db.pages.where("retention").equals("daily").filter(row => row.day !== sunnahDay()).delete();
      })
      .catch(() => {});
  return response.data;
}

// Install the small navigation and catalog datasets even before their first menu opens.
// Pages and full book outlines are added as readers visit them.
export async function warmStaticReader(paths: string[]) {
  if (readerEditMode()) return;
  for (const url of paths) {
    const path = readerApiKey(url);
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
