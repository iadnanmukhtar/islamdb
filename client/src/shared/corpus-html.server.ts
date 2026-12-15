import { isPublicPage } from "./book-redirect";
import { readerApiPath } from "./api-path";
import { temporaryBrowserHeader } from "../../../shared/reader-cache-policy";
import { collections } from "../features/library/collections";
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
  /^\/(?:[a-z][\w-]*:\d+(?:[.:/-]\d+)*[a-zA-Z]*|[a-z][\w-]*\/\d+(?:[./]\d+)*|(?:quran|index|books|riyad|ahmad|bukhari|muslim|tirmidhi|abudawud|nasai|ibnmajah)|(?:sharh|quran\/tafsir)\/[\w-]+|sharh\/[\w-]+\/[\w-]+:[\d.]+|quran\/(?:page\/\d+|(?:tafsir\/[\w-]+|translations|[\w-]+)\/(?:quran:\d+:\d+(?:-\d+)?|\d+(?:\/\d+)*)))$/;
// Additional single-segment roots qualify after the public pages API identifies the book.
const observedBookRoots = new Set<string>();
const reserved =
  /^\/(?:index\/.+|api|admin|blog|community|notebook|bookmarks|settings|mcp|quran\/(?:review|settings))(?:\/|$)/;
declare const __CORPUS_HTML_BUILD__: string;
const htmlBuild = typeof __CORPUS_HTML_BUILD__ === "undefined" ? randomUUID() : __CORPUS_HTML_BUILD__;
class SkipCache extends Error {}

export function cacheReaderHtml(renderPage: (event: H3Event) => Promise<any>) {
  return eventHandler(async (event) => {
    // Hydration consumes Solid's inline data without calling the JSON loader.
    // Hand the browser only the public paths it needs to populate its durable store.
    async function render(event: H3Event) {
      const result = await renderPage(event);
      const paths = event.context.staticReaderPaths as Set<string> | undefined;
      if (!paths?.size || typeof result !== "string" || event.context.flushPaths) return result;
      const manifest = JSON.stringify([...paths].map(readerApiPath)).replace(/</g, "\\u003c");
      return result.replace("</body>", () => '<script type="application/json" id="reader-static-paths">' + manifest + '</script></body>');
    }
    const { req, res } = event.node;
    const url = getRequestURL(event);
    const search = new URLSearchParams(url.search);
    search.delete("flush");
    const catalogType = search.get("type") ?? search.get("tab");
    const catalogTab = url.pathname === "/books" && search.size === 1 &&
      (collections.some(([tab]) => search.get(tab) === "" || catalogType === tab) || ["sirah", "trans", "quran"].includes(catalogType ?? ""));
    const address = url.pathname + (catalogTab ? "?" + search.toString() : "");
    const publicDocument = isPublicPage(url.pathname) || /^\/(?:help(?:\/[\w-]+)*|mcp-server|epub\/[\w-]+)$/.test(url.pathname);
    const publicReader = publicDocument || publicPath.test(url.pathname) || observedBookRoots.has(url.pathname);
    const directory = resolve(process.env.ISLAMDB_STATE_DIR || resolve(homedir(), ".islamdb"), "cache");
    const htmlIdentity = ["html", htmlBuild, url.origin, address];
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
    if (logTimings && req.method === "GET" && publicReader && !reserved.test(url.pathname)) {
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
      const temporaryPaths = new Set<string>();
      event.context.temporaryFlushPaths = temporaryPaths;
      const result = await render(event);
      if (typeof result !== "string" || !result.includes("</body>")) return result;
      if (publicReader || event.context.publicBookRoot === url.pathname)
        tags.add("key:" + corpusKey(htmlIdentity, true));
      res.setHeader("Cache-Control", "private, no-store");
      const manifest = JSON.stringify({tags:[...tags], paths:[...paths], temporaryPaths:[...temporaryPaths]}).replace(/</g, "\\u003c");
      return result.replace("</body>", () => '<script type="application/json" id="reader-flush-data">' + manifest + '</script></body>');
    }
    if (
      req.method !== "GET" ||
      req.headers.cookie ||
      req.headers.authorization ||
      req.headers.range ||
      req.headers["x-server-function"] ||
      reserved.test(url.pathname) ||
      (url.search && !catalogTab) ||
      (req.headers.accept && !/text\/html|\*\/\*/.test(req.headers.accept))
    )
      return render(event);

    if (!publicReader) {
      const result = await render(event);
      if (event.context.publicBookRoot === url.pathname && res.statusCode === 200 && !event.context.readerDataFailed)
        observedBookRoots.add(url.pathname);
      return result;
    }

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
        false, trace, {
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
      res.setHeader("Cache-Control", temporaryBrowserHeader("else"));
      res.appendHeader("Vary", "Cookie, Authorization, X-Server-Function, Accept, Range");
      return cached.html;
    } catch (error) {
      if (error instanceof HtmlClaimQueueFull) {
        // The landing page can render from its already cached public datasets.
        if (url.pathname === "/quran") {
          res.setHeader("X-Reader-HTML-Cache", "bypass-busy");
          return render(event);
        }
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
