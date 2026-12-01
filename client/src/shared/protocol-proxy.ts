import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import type { APIEvent } from "@solidjs/start/server";

// Keep the request target, signed headers and exact body bytes for verification by the protocol owner.
export async function forwardProtocol({ request }: APIEvent) {
  const url = new URL(request.url);
  if (url.pathname === "/webfinger-protocol")
    url.pathname = "/.well-known/webfinger";
  const webhook = /^\/(?:quran\/)?api\/payments\/webhook$/.test(url.pathname);
  const native = url.pathname.startsWith("/quran/api/memorization/");
  const headers = new Headers();
  for (const name of [
    "accept",
    "content-type",
    "date",
    "digest",
    "signature",
    "stripe-signature",
    ...(native ? ["authorization"] : []),
  ]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!webhook && !native) headers.set("host", url.host);
  const target = new URL(
    process.env.ISLAMDB_API_ORIGIN || "http://127.0.0.1:3005",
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
      outgoing.on("error", reject);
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
    "x-content-type-options",
  ]) {
    const value = upstream.headers[name];
    if (value) out.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  return new Response(Readable.toWeb(upstream) as ReadableStream, {
    status: upstream.statusCode,
    headers: out,
  });
}
