import { queryOriginHeaders } from "./query-origin";
import { logFailure } from "../../../server/logFailure";
import { apiOrigin } from "./api-origin";
import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import type { FetchEvent } from "@solidjs/start/server";

// Keep the request target, signed headers and exact body bytes for verification by the protocol owner.
export async function forwardProtocol({ request, clientAddress }: FetchEvent) {
  const url = new URL(request.url);
  const webhook = /^\/(?:quran\/)?api\/payments\/webhook$/.test(url.pathname);
  const mcp = /^\/mcp\/?$/.test(url.pathname);
  const native = url.pathname.startsWith("/quran/api/memorization/");
  const headers = new Headers(queryOriginHeaders(request, native));
  for (const name of [
    "accept",
    "content-type",
    ...(webhook ? ["stripe-signature"] : []),
    ...(mcp ? ["origin", "mcp-protocol-version", "x-request-id"] : []),
    ...(native ? ["authorization"] : []),
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (mcp && clientAddress) headers.set("x-islamdb-client-ip", clientAddress);
  if (!mcp && !webhook && !native) headers.set("host", url.host);
  const target = new URL(
    apiOrigin(),
  );
  const transport = target.protocol === "https:" ? https : http;
  const upstream = await new Promise<http.IncomingMessage>(
    (resolve, reject) => {
      const outgoing = transport.request(
        target,
        {
          path: url.pathname + url.search,
          method: request.method,
          headers: Object.fromEntries(headers),
          signal: request.signal,
        },
        resolve,
      );
      outgoing.on("error", (error) => {
        if (!request.signal.aborted) {
          logFailure("Reader proxy request failed", error, {
            method: request.method,
            service: webhook ? "payment webhook" : mcp ? "MCP" : native ? "memorization" : "API",
          });
        }
        reject(error);
      });
      if (request.body && !["GET", "HEAD"].includes(request.method)) {
        const body = Readable.from(
          request.body as unknown as AsyncIterable<Uint8Array>,
        );
        body.on("error", (err) => outgoing.destroy(err));
        body.pipe(outgoing);
      } else outgoing.end();
    },
  );
  const out = new Headers();
  for (const name of [
    "content-type",
    "cache-control",
    "retry-after",
    ...(mcp ? [
      "allow", "mcp-protocol-version", "x-request-id", "x-robots-tag",
      "ratelimit-limit", "ratelimit-remaining", "ratelimit-reset", "ratelimit-policy",
      "access-control-allow-origin", "access-control-allow-methods",
      "access-control-allow-headers", "access-control-expose-headers",
    ] : []),
    "x-content-type-options",
  ]) {
    const value = upstream.headers[name];
    if (value) out.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const empty = request.method === "HEAD" || upstream.statusCode === 204 || upstream.statusCode === 304;
  if (empty) upstream.resume();
  return new Response(empty ? null : Readable.toWeb(upstream) as ReadableStream, {
    status: upstream.statusCode,
    headers: out,
  });
}
