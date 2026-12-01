import type { Response } from "express";
import { createHash } from "node:crypto";

export function sendPublic(res: Response, data: unknown) {
  const body = JSON.stringify(data);
  res.set({
    ETag: '"' + createHash("sha256").update(body).digest("base64url") + '"',
    "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
  });
  res.type("application/json").send(body);
}
