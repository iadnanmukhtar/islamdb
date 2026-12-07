import { queryRequest } from "../slowQuery.js";
import type { Response } from "express";
import { createHash } from "node:crypto";

export function sendPublic(res: Response, data: unknown, revalidate = false) {
  const body = JSON.stringify(data);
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
