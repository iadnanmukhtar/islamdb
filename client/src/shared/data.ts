import { logFailure } from "../../../server/logFailure";
import { apiOrigin } from "./api-origin";
import Dexie, { type Table } from "dexie";
import { queryOriginHeaders } from "./query-origin";
import { getRequestEvent, isServer } from "solid-js/web";
export type Row = Record<string, any>;
type Cached = { readerRevision?: number; key: string; data: Row; used: number; expires: number };
class Library extends Dexie {
  pages!: Table<Cached, string>;
  notes!: Table<Row, [string, string]>;
  reviews!: Table<Row, string>;
  constructor() {
    super("islamdb-study");
    this.version(1).stores({
      pages: "key,used",
      notes: "[owner+source_key],owner",
      reviews: "attempt_token,owner",
    });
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
  } | null;
}
export async function fetchApi(path: string, method = "GET", body?: unknown, options?: Pick<RequestInit, "cache" | "headers">) {
  if (!path.startsWith("/") || path.startsWith("//"))
    throw Error("Invalid API path");
  const headers = new Headers(options?.headers);
  if (isServer) {
    for (const [name, value] of Object.entries(queryOriginHeaders(getRequestEvent()?.request)))
      headers.set(name, value);
  }
  const session = !isServer && auth();
  if (session && !headers.has("Authorization")) headers.set("Authorization", "Bearer " + session.token);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const origin = isServer
    ? apiOrigin()
    : "";
  const pending = fetch(origin + "/api/v1" + path, {
    cache: options?.cache ?? (!isServer && localStorage.getItem("hadithdb_edit_mode") === "1" ? "no-store" : undefined),
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!isServer) return pending;
  try {
    return await pending;
  } catch (error) {
    logFailure("Reader could not reach the API", error, { method });
    throw error;
  }
}
export async function request(path: string, method = "GET", body?: unknown, options?: Pick<RequestInit, "cache" | "headers">) {
  const res = await fetchApi(path, method, body, options);
  const data = await res.json();
  if (!res.ok)
    throw Object.assign(Error(data.error || data.message || "Request failed"), {
      status: res.status,
    });
  return { data, cache: res.headers.get("cache-control") || "" };
}
export async function json(path: string, method = "GET", body?: unknown) {
  return (await request(path, method, body)).data;
}
function missingVirtualSource(data?: Row) {
  if (!data?.book?.virtual) return false;
  const missing = (item: Row) => item.virtualId != null && !item.sourceAlias;
  return (data.item && missing(data.item)) || data.items?.some(missing);
}
export async function load(path: string): Promise<Row> {
  const cacheable =
    !isServer && localStorage.getItem("hadithdb_edit_mode") !== "1" &&
    (path.startsWith("/pages/") ||
      path.startsWith("/reader/quran/study-outline/") ||
      path.startsWith("/reader/quran/study-words/") ||
      path.startsWith("/reader/quran/tajwid/") ||
      path.startsWith("/reader/hadith/")) &&
    !/^\/pages\/(?:community|blog|settings|bookmarks|quran\/(?:review|settings))\b/.test(
      path,
    ) &&
    !path.includes("q=");
  const cached = cacheable
    ? await db.pages.get(path).catch(() => undefined)
    : undefined;
  // Share cards need the original book name and the portable Arabic Quran text.
  const bookReader = path.startsWith("/reader/hadith/") ||
    cached?.data.book?.type === "sirah" ||
    cached?.data.book?.type === "hadith" || /^\/pages\/quran:\d/.test(path);
  const tafsirPassage = /^\/pages\/quran\/tafsir\/[^/]+\/(?:quran:|\d)/.test(path);
  const currentTafsir = !tafsirPassage || cached?.data.tafsirReader || cached?.data.canonicalHref && !cached?.data.items;
  const currentShape = !missingVirtualSource(cached?.data) && (!path.startsWith("/pages/sharh/") || !!cached?.data.navigation) &&
    (!/^\/pages\/quran\/page\/\d+/.test(path) || cached?.data.words?.[0]?.passageTone != null);
  if (currentTafsir && currentShape && cached && cached.expires > Date.now() && (!(bookReader || tafsirPassage || path.startsWith("/pages/sharh/")) || (cached.readerRevision ?? 0) >= (cached.data.book?.virtual ? 8 : 7))) {
    await db.pages.update(path, { used: Date.now() }).catch(() => {});
    return cached.data;
  }
  let response;
  try {
    response = await request(path);
    // The browser HTTP cache can outlive the IndexedDB reader revision.
    if (!isServer && missingVirtualSource(response.data))
      response = await request(path, "GET", undefined, { cache: "reload" });
  } catch (error) {
    if (currentTafsir && cached && error instanceof TypeError && !(cached.data.book?.type === "sirah" && cached.data.item && !cached.data.readingPage)) return cached.data;
    throw error;
  }
  if (cacheable && response.cache.includes("public"))
    await db
      .transaction("rw", db.pages, async () => {
        const now = Date.now();
        await db.pages.put({
          key: path,
          readerRevision: 8,
          data: response.data,
          used: now,
          expires: now + 86400000,
        });
        const extra = (await db.pages.count()) - 5000;
        if (extra > 0) await db.pages.orderBy("used").limit(extra).delete();
      })
      .catch(() => {});
  return response.data;
}
