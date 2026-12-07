import { HtmlClaimQueueFull } from "../../../server/http/corpusWriterQueue";
import { CacheClaimTrace } from "../../../server/http/cacheClaimTrace";
import { eventHandler, getRequestURL, type H3Event } from "vinxi/http";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { cacheCorpus, corpusKey, ReaderDisconnectedBeforeClaim } from "../../../server/http/corpusCache";

// Solid renders account and editor surfaces on other routes. Only anonymous
// document GETs for explicit corpus addresses can enter this cache.
const publicPath =
  /^\/(?:[a-z][\w-]*:\d+(?:[.:/-]\d+)*|[a-z][\w-]*\/\d+(?:[./]\d+)*|(?:bukhari|muslim|tirmidhi|abudawud|nasai|ibnmajah)|(?:sharh|quran\/tafsir)\/[\w-]+|sharh\/[\w-]+\/[\w-]+:[\d.]+|quran\/(?:page\/\d+|(?:tafsir\/[\w-]+|translations|[\w-]+)\/(?:quran:\d+:\d+(?:-\d+)?|\d+(?:\/\d+)*)))$/;
const reserved =
  /^\/(?:index|api|admin|blog|community|notebook|bookmarks|settings|mcp|quran\/(?:review|settings))(?:\/|$)/;
declare const __CORPUS_HTML_BUILD__: string;
const htmlBuild = typeof __CORPUS_HTML_BUILD__ === "undefined" ? randomUUID() : __CORPUS_HTML_BUILD__;
class SkipCache extends Error {}

export function cacheReaderHtml(render: (event: H3Event) => Promise<any>) {
  return eventHandler(async (event) => {
    const { req, res } = event.node;
    const url = getRequestURL(event);
    const htmlIdentity = ["html", htmlBuild, url.origin, url.pathname];
    let cachePhase = "bypass";
    let trace: CacheClaimTrace | undefined;
    let requestId: string | undefined;
    let warned = false;
    const logTimings = process.env.ISLAMDB_LOG_READER_CACHE_TIMINGS === "true";
    const started = performance.now();
    const connected = () => !res.destroyed && !req.aborted && !req.socket.destroyed;
    function logTiming(name: string) {
      requestId ??= randomUUID();
      console.warn(JSON.stringify({ timestamp: new Date().toISOString(), event: name, requestId,
        path: url.pathname, elapsedMs: Math.round(performance.now() - started),
        htmlCache: res.getHeader("X-Reader-HTML-Cache") ?? cachePhase, ...trace?.snapshot() }));
    }
    if (logTimings && req.method === "GET" && publicPath.test(url.pathname) && !reserved.test(url.pathname)) {
      const timer = setTimeout(() => {
        warned = true;
        logTiming("slow_reader_request");
      }, 5000);
      timer.unref();
      const done = () => {
        clearTimeout(timer);
        res.off("finish", done);
        res.off("close", done);
      };
      res.once("finish", done);
      res.once("close", done);
    }
    if (req.method === "GET" && url.searchParams.has("flush") && !req.headers["x-server-function"]) {
      const tags = new Set<string>();
      event.context.readerBodyTags = tags;
      const paths = new Set<string>();
      event.context.flushPaths = paths;
      const result = await render(event);
      if (typeof result !== "string" || !result.includes("</body>")) return result;
      if (publicPath.test(url.pathname))
        tags.add("key:" + corpusKey(htmlIdentity, true));
      res.setHeader("Cache-Control", "private, no-store");
      const manifest = JSON.stringify({tags:[...tags], paths:[...paths]}).replace(/</g, "\\u003c");
      return result.replace("</body>", () => '<script type="application/json" id="reader-flush-data">' + manifest + '</script></body>');
    }
    if (
      req.method !== "GET" ||
      req.headers.cookie ||
      req.headers.authorization ||
      req.headers.range ||
      req.headers["x-server-function"] ||
      reserved.test(url.pathname) ||
      !publicPath.test(url.pathname) ||
      url.search ||
      (req.headers.accept && !/text\/html|\*\/\*/.test(req.headers.accept))
    )
      return render(event);

    const directory = resolve(
      process.env.ISLAMDB_STATE_DIR || resolve(homedir(), ".islamdb"),
      "cache",
    );
    let ownResult: unknown;
    let rendered = false;
    try {
      cachePhase = "pending";
      if (logTimings) trace = new CacheClaimTrace();
      const cached = await cacheCorpus(
        directory,
        htmlIdentity,
        async () => {
          if (trace) trace.connectedAtBuild = connected();
          trace?.enter("render");
          event.context.readerBodyTags = new Set<string>();
          ownResult = await render(event);
          trace?.enter("publish");
          rendered = true;
          if (
            typeof ownResult !== "string" ||
            res.statusCode !== 200 ||
            res.hasHeader("set-cookie") ||
            res.hasHeader("location") ||
            res.hasHeader("content-security-policy") ||
            event.context.readerDataFailed ||
            !ownResult.includes("</html>") ||
            /Unable to open this page|window\.location=|nonce="/.test(ownResult)
          )
            throw new SkipCache();
          const headers: Record<string, string> = {};
          for (const key of [
            "content-type",
            "cache-control",
            "content-language",
            "x-robots-tag",
            "referrer-policy",
            "link",
          ]) {
            const value = res.getHeader(key);
            if (typeof value === "string") headers[key] = value;
          }
          return { html: ownResult, headers };
        },
        (result) => {
          res.setHeader("X-Reader-HTML-Cache", result);
        },
        () => [...event.context.readerBodyTags],
        false, false, trace, {
          connected,
          bytes: page => Buffer.byteLength(page.html),
          published: logTimings ? () => {
            if (performance.now() - started >= 5000) logTiming("reader_cache_publish_complete");
          } : undefined,
        },
      );
      if (res.getHeader("X-Reader-HTML-Cache") === "miss" && process.env.ISLAMDB_LOG_CACHE_MISSES === "true")
        console.info(JSON.stringify({ timestamp: new Date().toISOString(), event: "cache_miss",
          service: "reader", cache: "html", path: url.pathname, origin: url.origin }));
      for (const [name, value] of Object.entries(cached.headers))
        res.setHeader(name, value);
      return cached.html;
    } catch (error) {
      if (error instanceof HtmlClaimQueueFull) {
        res.statusCode = 503;
        res.setHeader("Retry-After", "5");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Reader-HTML-Cache", "busy");
        return "Service temporarily unavailable. Please try again shortly.";
      }
      if (error instanceof ReaderDisconnectedBeforeClaim) {
        cachePhase = "disconnected";
        return;
      }
      if (!(error instanceof SkipCache)) throw error;
      if (!res.headersSent) res.removeHeader("X-Reader-HTML-Cache");
      return rendered ? ownResult : render(event);
    } finally {
      if (trace && (warned || performance.now() - started >= 5000 || trace.connectedAtBuild === false))
        logTiming("reader_cache_complete");
    }
  });
}
