import { queryRequest } from "../slowQuery.js";
import type { Response } from "express";
import { createHash } from "node:crypto";

export function sendPublic(res: Response, data: unknown, revalidate = false) {
  const body = JSON.stringify(data);
  const keys = queryRequest.getStore()?.flushKeys;
  if (keys?.size) res.set("X-Reader-Cache-Keys", [...keys].join(","));
  if (keys) res.vary("X-Reader-Cache-Trace");
  const metrics = queryRequest.getStore()?.readerCache;
  if (metrics?.length) res.set("Server-Timing", metrics.map(result => "reader-" + result).join(", "));
  res.set({
    ETag: '"' + createHash("sha256").update(body).digest("base64url") + '"',
    "Cache-Control": revalidate ? "public, no-cache" : "public, max-age=86400, stale-while-revalidate=604800",
  });
  res.type("application/json").send(body);
}
