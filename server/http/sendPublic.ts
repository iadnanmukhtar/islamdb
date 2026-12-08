import { queryRequest } from "../slowQuery.js";
import type { Response } from "express";
import { jsonETag } from "./corpusCache.js";

export function publicHeaders(res: Response, etag: string, revalidate: boolean) {
  const context = queryRequest.getStore();
  const keys = context?.flushKeys;
  if (keys?.size) res.set("X-Reader-Cache-Keys", [...keys].join(","));
  res.vary("X-Reader-Cache-Trace");
  res.vary("X-IslamDB-Reader-Fresh");
  const metrics = context?.readerCache;
  if (metrics?.length) res.set("Server-Timing", metrics.map(result => "reader-" + result).join(", "));
  res.set({
    ETag: etag,
    "Cache-Control": context?.freshReader ? "private, no-store" : revalidate ? "public, no-cache" : "public, max-age=86400, stale-while-revalidate=604800",
  });
}

export function sendPublic(res: Response, data: unknown, revalidate = false, etag?: string) {
  const body = JSON.stringify(data);
  publicHeaders(res, etag ?? jsonETag(body), revalidate);
  res.type("application/json").send(body);
}
