import { queryOriginHeaders } from "../../../shared/query-origin";
import { apiOrigin } from "../../../shared/api-origin";
import type { APIEvent } from "@solidjs/start/server";
async function forward({ request }: APIEvent) {
  const url = new URL(request.url);
  const write = !["GET", "HEAD"].includes(request.method);
  if (write && request.headers.get("origin") !== url.origin)
    return new Response("Invalid origin", { status: 403 });
  const headers = new Headers(queryOriginHeaders(request, true));
  for (const name of [
    "authorization",
    "cookie",
    "content-type",
    "if-none-match",
    "x-islamdb-reader-fresh",
    "x-reader-cache-trace",
  ])
    if (request.headers.has(name))
      headers.set(name, request.headers.get(name)!);
  // Fetch adds no-cache to conditional requests unless given an explicit policy.
  // Preserve the browser validator through to Express for unchanged public responses.
  if (headers.has("if-none-match"))
    headers.set("cache-control", request.headers.get("cache-control") || "max-age=0");
  if (write && url.pathname === "/api/v1/notebook/drive/connect") {
    headers.set("origin", url.origin);
    const requestedWith = request.headers.get("x-requested-with");
    if (requestedWith) headers.set("x-requested-with", requestedWith);
  }
  const res = await fetch(
    apiOrigin() +
      url.pathname +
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
    "x-reader-cache-keys",
    "vary",
    "referrer-policy",
    "x-robots-tag",
    "x-content-type-options",
  ])
    if (res.headers.has(key)) out.set(key, res.headers.get(key)!);
  return new Response(res.body, { headers: out, status: res.status });
}
export function GET(event: APIEvent) {
  return forward(event);
}
export function HEAD(event: APIEvent) {
  return forward(event);
}
export function POST(event: APIEvent) {
  return forward(event);
}
export function PUT(event: APIEvent) {
  return forward(event);
}
export function DELETE(event: APIEvent) {
  return forward(event);
}
export function PATCH(event: APIEvent) {
  return forward(event);
}
