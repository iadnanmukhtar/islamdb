import Dexie, { type Table } from "dexie";
import { isServer } from "solid-js/web";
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
export function auth() {
  return JSON.parse(sessionStorage.getItem("islamdb-session") || "null") as {
    uid: string;
    token: string;
  } | null;
}
export async function fetchApi(path: string, method = "GET", body?: unknown, options?: Pick<RequestInit, "cache" | "headers">) {
  if (!path.startsWith("/") || path.startsWith("//"))
    throw Error("Invalid API path");
  const headers = new Headers(options?.headers);
  const session = !isServer && auth();
  if (session) headers.set("Authorization", "Bearer " + session.token);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const origin = isServer
    ? process.env.ISLAMDB_API_ORIGIN || "http://127.0.0.1:3005"
    : "";
  return fetch(origin + "/api/v1" + path, {
    cache: options?.cache,
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
export async function request(path: string, method = "GET", body?: unknown) {
  const res = await fetchApi(path, method, body);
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
export async function load(path: string): Promise<Row> {
  const cacheable =
    !isServer &&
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
  const currentShape = (!path.startsWith("/pages/sharh/") || !!cached?.data.navigation) &&
    (!/^\/pages\/quran\/page\/\d+/.test(path) || cached?.data.words?.[0]?.passageTone != null);
  if (currentTafsir && currentShape && cached && cached.expires > Date.now() && (!(bookReader || tafsirPassage || path.startsWith("/pages/sharh/")) || cached.readerRevision === 7)) {
    await db.pages.update(path, { used: Date.now() }).catch(() => {});
    return cached.data;
  }
  let response;
  try {
    response = await request(path);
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
          readerRevision: 7,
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
