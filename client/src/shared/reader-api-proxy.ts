import { communityAccessCookie } from "../../../shared/community-access";
import { recoveryCookie, recoveryRoute } from "../../../shared/session-recovery";
import { queryOriginHeaders } from "./query-origin";
import { apiOrigin } from "./api-origin";
import type { APIEvent } from "@solidjs/start/server";
export async function forwardReaderApi({ request }: APIEvent) {
  const url = new URL(request.url);
  const pathname = url.pathname.replace(/^\/quran(?=\/api\/v1\/)/, "");
  const write = !["GET", "HEAD"].includes(request.method);
  if (write && request.headers.get("origin") !== url.origin)
    return new Response("Invalid origin", { status: 403 });
  const headers = new Headers(queryOriginHeaders(request, true));
  for (const name of [
    "authorization",
    "content-type",
    "if-none-match",
    "x-islamdb-reader-fresh",
    "x-reader-cache-trace",
  ])
    if (request.headers.has(name))
      headers.set(name, request.headers.get(name)!);
  const restore = pathname === "/api/v1/login" + recoveryRoute;
  if (restore && request.headers.get("sec-fetch-site") === "same-origin")
    headers.set("sec-fetch-site", "same-origin");
  const cookies = request.headers.get("cookie")?.split(/;\s*/).filter(cookie =>
    restore || pathname === "/api/v1/login/session" || !cookie.startsWith(recoveryCookie + "="));
  if (cookies?.length) headers.set("cookie", cookies.join("; "));
  // Fetch adds no-cache to conditional requests unless given an explicit policy.
  // Preserve the browser validator through to Express for unchanged public responses.
  if (headers.has("if-none-match"))
    headers.set("cache-control", request.headers.get("cache-control") || "max-age=0");
  if (write && pathname === "/api/v1/notebook/drive/connect") {
    headers.set("origin", url.origin);
    const requestedWith = request.headers.get("x-requested-with");
    if (requestedWith) headers.set("x-requested-with", requestedWith);
  }
  const res = await fetch(
    apiOrigin() +
      pathname +
      url.search,
    {
      method: request.method,
      headers,
      body: write ? await request.arrayBuffer() : undefined,
      redirect: "manual",
    },
  );
  const out = new Headers();
  for (const key of [
    "content-type",
    "content-disposition",
    "cache-control",
    "etag",
    "server-timing",
    "x-reader-retention",
    "x-reader-content",
    "x-reader-cache-keys",
    "vary",
    "referrer-policy",
    "x-robots-tag",
    "x-content-type-options",
  ])
    if (res.headers.has(key)) out.set(key, res.headers.get(key)!);
  // Some host/path combinations reach the reader without the nginx robots header.
  const publicAsset = /^\/api\/v1\/(?:community\/(?:media|profile-photo)\/|books\/[^/]+\/download\.(?:json|epub)$)/.test(pathname);
  if (!publicAsset && !out.has("x-robots-tag")) out.set("x-robots-tag", "noindex, nofollow");
  if (pathname.startsWith("/api/v1/login/")) {
    for (const cookie of res.headers.getSetCookie())
      if (cookie.startsWith(communityAccessCookie + "=") || cookie.startsWith(recoveryCookie + "="))
        out.append("Set-Cookie", cookie);
  }
  return new Response(res.body, { headers: out, status: res.status });
}
