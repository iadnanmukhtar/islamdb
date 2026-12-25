import { contentBucket, temporaryBrowserHeader, type Content } from "../../shared/reader-cache-policy.js";
import { queryRequest } from "../slowQuery.js";
import type { Response } from "express";
import { jsonETag } from "./corpusCache.js";

export function setReaderPolicy(res: Response, content: Content) {
  res.set({"X-Reader-Content": content, "X-Reader-Retention": contentBucket(content)});
}

export function publicHeaders(res: Response, etag: string) {
  const context = queryRequest.getStore();
  const keys = context?.flushKeys;
  if (keys?.size) res.set("X-Reader-Cache-Keys", [...keys].join(","));
  res.vary("X-Reader-Cache-Trace");
  res.vary("X-IslamDB-Reader-Fresh");
  const metrics = context?.readerCache;
  if (metrics?.length) res.set("Server-Timing", metrics.map(result => "reader-" + result).join(", "));
  const retention = res.getHeader("X-Reader-Retention");
  const browser = retention === "static" || retention === "daily";
  let cacheControl = "private, no-store";
  if (!context?.memberTranslations && !context?.freshReader && !keys) {
    if (browser) cacheControl = "private, no-cache";
    if (retention === "lru") {
      cacheControl = res.locals?.revalidateReader ? "private, no-cache" : temporaryBrowserHeader(res.getHeader("X-Reader-Content") as Content);
      res.vary("Cookie");
      res.vary("Authorization");
    }
  }
  res.set({
    ETag: etag,
    "Cache-Control": cacheControl,
  });
}

export function sendPublic(res: Response, data: unknown, etag?: string) {
  const body = JSON.stringify(data);
  publicHeaders(res, etag ?? jsonETag(body));
  res.type("application/json").send(body);
}
