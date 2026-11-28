import Dexie, { type Table } from "dexie";
import { isServer } from "solid-js/web";
export type Row = Record<string, any>;
type Cached = { key: string; data: Row; used: number; expires: number };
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
export async function request(path: string, method = "GET", body?: unknown) {
  if (!path.startsWith("/") || path.startsWith("//"))
    throw Error("Invalid API path");
  const headers = new Headers();
  const session = !isServer && auth();
  if (session) headers.set("Authorization", "Bearer " + session.token);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const origin = isServer
    ? process.env.ISLAMDB_API_ORIGIN || "http://127.0.0.1:3005"
    : "";
  const res = await fetch(origin + "/api/v1" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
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
      path.startsWith("/reader/quran/tajwid/") ||
      path.startsWith("/reader/hadith/")) &&
    !/^\/pages\/(?:community|blog|settings|bookmarks|quran\/(?:review|settings))\b/.test(
      path,
    ) &&
    !path.includes("q=");
  const cached = cacheable
    ? await db.pages.get(path).catch(() => undefined)
    : undefined;
  if (cached && cached.expires > Date.now()) {
    await db.pages.update(path, { used: Date.now() }).catch(() => {});
    return cached.data;
  }
  let response;
  try {
    response = await request(path);
  } catch (error) {
    if (cached && error instanceof TypeError) return cached.data;
    throw error;
  }
  if (cacheable && response.cache.includes("public"))
    await db
      .transaction("rw", db.pages, async () => {
        const now = Date.now();
        await db.pages.put({
          key: path,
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
