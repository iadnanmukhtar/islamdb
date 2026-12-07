import { addTiming, type RequestTimings } from "../../../shared/request-timings";
import { eventHandler, getRequestURL, type H3Event } from "vinxi/http";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { cacheCorpus, corpusKey } from "../../../server/http/corpusCache";

// Solid renders account and editor surfaces on other routes. Only anonymous
// document GETs for explicit corpus addresses can enter this cache.
const publicPath =
  /^\/(?:[a-z][\w-]*:\d+(?:[.:/-]\d+)*|[a-z][\w-]*\/\d+(?:[./]\d+)*|(?:bukhari|muslim|tirmidhi|abudawud|nasai|ibnmajah)|(?:sharh|quran\/tafsir)\/[\w-]+|sharh\/[\w-]+\/[\w-]+:[\d.]+|quran\/(?:page\/\d+|(?:tafsir\/[\w-]+|translations|[\w-]+)\/(?:quran:\d+:\d+(?:-\d+)?|\d+(?:\/\d+)*)))$/;
const reserved =
  /^\/(?:index|api|admin|blog|community|notebook|bookmarks|settings|mcp|quran\/(?:review|settings|tafsir\/[\w-]+\/\d+\/\d+\/\d+))(?:\/|$)/;
declare const __CORPUS_HTML_BUILD__: string;
const htmlBuild = typeof __CORPUS_HTML_BUILD__ === "undefined" ? randomUUID() : __CORPUS_HTML_BUILD__;
class SkipCache extends Error {}

export function cacheReaderHtml(render: (event: H3Event) => Promise<any>) {
  return eventHandler(async (event) => {
    const { req, res } = event.node;
    const url = getRequestURL(event);
    const htmlIdentity = ["html", htmlBuild, url.origin, url.pathname, process.env.ISLAMDB_CANONICAL_HADITH === "true"];
    let cachePhase = "bypass";
    if (req.method === "GET" && publicPath.test(url.pathname) && !reserved.test(url.pathname)) {
      const started = performance.now();
      const timings: RequestTimings = event.context.readerTimings = {};
      const timer = setTimeout(() => {
        console.warn(JSON.stringify({ timestamp: new Date().toISOString(), event: "slow_reader_request",
          path: url.pathname, elapsedMs: Math.round(performance.now() - started),
          timings, htmlCache: res.getHeader("X-Reader-HTML-Cache") ?? cachePhase }));
      }, 5000);
      timer.unref();
      const done = () => {
        clearTimeout(timer);
        const elapsedMs = Math.round(performance.now() - started);
        if (elapsedMs >= 5000) console.warn(JSON.stringify({ timestamp: new Date().toISOString(),
          event: "slow_reader_complete", path: url.pathname, elapsedMs, timings,
          htmlCache: res.getHeader("X-Reader-HTML-Cache") ?? cachePhase, completed: res.writableFinished }));
        res.off("finish", done);
        res.off("close", done);
      };
      res.once("finish", done);
      res.once("close", done);
    }
    async function renderTimed() {
      const start = performance.now();
      try { return await render(event); }
      finally { addTiming(event.context.readerTimings, "ssr", performance.now() - start); }
    }
    if (req.method === "GET" && url.searchParams.has("flush") && !req.headers["x-server-function"]) {
      const tags = new Set<string>();
      event.context.readerBodyTags = tags;
      const paths = new Set<string>();
      event.context.flushPaths = paths;
      const result = await renderTimed();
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
      return renderTimed();

    const directory = resolve(
      process.env.ISLAMDB_STATE_DIR || resolve(homedir(), ".islamdb"),
      "cache",
    );
    let ownResult: unknown;
    let rendered = false;
    try {
      cachePhase = "pending";
      const cached = await cacheCorpus(
        directory,
        htmlIdentity,
        async () => {
          event.context.readerBodyTags = new Set<string>();
          ownResult = await renderTimed();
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
        false, false, event.context.readerTimings,
      );
      if (res.getHeader("X-Reader-HTML-Cache") === "miss" && process.env.ISLAMDB_LOG_CACHE_MISSES === "true")
        console.info(JSON.stringify({ timestamp: new Date().toISOString(), event: "cache_miss",
          service: "reader", cache: "html", path: url.pathname, origin: url.origin }));
      for (const [name, value] of Object.entries(cached.headers))
        res.setHeader(name, value);
      return cached.html;
    } catch (error) {
      if (!(error instanceof SkipCache)) throw error;
      if (!res.headersSent) res.removeHeader("X-Reader-HTML-Cache");
      return rendered ? ownResult : renderTimed();
    }
  });
}
