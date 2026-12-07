import { canonicalHadithEnabled } from "../../scripts/config.js";
import { queryRequest } from "../slowQuery.js";
import type { Response } from "express";
import { createHash } from "node:crypto";

export function sendPublic(res: Response, data: unknown, revalidate = false) {
  // Old cached Hadith pages can contain taxonomy paths and the old tab state.
  const hadith = !canonicalHadithEnabled && (data as {book?: {type?: string}} | null)?.book?.type === "hadith";
  const body = hadith ? JSON.stringify(data, (key, value) =>
    key === "canonicalPath" ? undefined : key === "hasCanonicalContents" ? false : value) : JSON.stringify(data);
  const context = queryRequest.getStore();
  const keys = context?.flushKeys;
  if (keys?.size) res.set("X-Reader-Cache-Keys", [...keys].join(","));
  res.vary("X-Reader-Cache-Trace");
  res.vary("X-IslamDB-Reader-Fresh");
  const metrics = context?.readerCache;
  if (metrics?.length) res.set("Server-Timing", metrics.map(result => "reader-" + result).join(", "));
  res.set({
    ETag: '"' + createHash("sha256").update(body).digest("base64url") + '"',
    "Cache-Control": context?.freshReader ? "private, no-store" : revalidate ? "public, no-cache" : "public, max-age=86400, stale-while-revalidate=604800",
  });
  res.type("application/json").send(body);
}
