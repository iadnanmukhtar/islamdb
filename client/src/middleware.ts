import { canonicalHadithPath } from "../../shared/canonical-hadith-routes";
import { readerBookRedirect } from "./shared/book-redirects.server";
import { translationChapterRoute } from "../../shared/quran-translation-routes";
import { queryOriginHeaders } from "./shared/query-origin";
import { legacyQuranApiPath } from "./shared/quran-legacy-routes";
import { forwardApiRequest } from "./shared/versioned-api-proxy";
import { forwardProtocol } from "./shared/protocol-proxy";
import { apiOrigin } from "./shared/api-origin";
import { readerHostRedirect } from "./shared/site-brand";
import { createMiddleware } from "@solidjs/start/middleware";
import rules from "./shared/crawler-rules.txt?raw";

const xml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default createMiddleware({
  async onRequest(event) {
    const { request } = event;
    const url = new URL(request.url);
    const path = url.pathname;
    const started = performance.now();
    function redirect(target: string, status: number) {
      return new Response(null, { status, headers: {
        Location: target, "X-Reader-Timing": "redirect;dur=" + (performance.now() - started).toFixed(1),
      } });
    }
    const readRequest = ["GET", "HEAD"].includes(request.method);
    const canonical = readRequest && readerHostRedirect(url);
    if (canonical) return redirect(canonical, 302);
    if (readRequest && process.env.ISLAMDB_CANONICAL_HADITH !== "true" && canonicalHadithPath(path))
      return new Response("Page not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    const legacyApi = legacyQuranApiPath(path, readRequest);
    if (legacyApi) return forwardApiRequest(request, legacyApi);
    if (readRequest && (path === "/quran/progress" || path === "/quran/memorization-pages")) {
      url.pathname = "/quran/review";
      return Response.redirect(url, 301);
    }
    if (path === "/mcp" || path === "/mcp/") return forwardProtocol(event);
    if (!readRequest) return;
    if (["/quran/review", "/mudhakkir"].includes(path) && url.searchParams.has("help"))
      return Response.redirect(new URL("/help/mudhakkir", url), 301);
    const api = apiOrigin();
    const originHeaders = queryOriginHeaders(request);
    if (path === "/feed.atom") {
      const upstream = await fetch(api + "/api/v1/publications/feed?origin=" + encodeURIComponent(url.origin), {method:request.method, headers:originHeaders});
      return new Response(upstream.body, {status:upstream.status, headers:{
        "Content-Type": upstream.headers.get("content-type") || "application/atom+xml", "Cache-Control":"no-store",
      }});
    }
    if (path === "/robots.txt")
      return new Response(rules.trimEnd() + "\n\nSitemap: " + url.origin + "/sitemap.xml\n", {
        headers: {"Content-Type":"text/plain; charset=utf-8"},
      });
    const match = /^(\/quran)?\/sitemap(?:-([\w-]+))?\.(xml|txt)$/.exec(path);
    if (!match) {
      if ((translationChapterRoute.test(path) || request.headers.get("accept")?.includes("text/html")) &&
          /^\/(?:quran\/(?:tafsir\/)?|tafsir\/)?[a-z][a-z0-9_-]*(?:[:/]|$)/.test(path) &&
          !/^\/(?:quran\/api|api|community|admin|blog|books|settings|help|notebook|bookmarks|_build|offline)(?:\/|$)/.test(path)) {
        const target = await readerBookRedirect(path, originHeaders);
        if (target && target !== path && /^\/(?!\/)/.test(target)) {
          url.pathname = target;
          return redirect(url.href, translationChapterRoute.test(path) ? 302 : 301);
        }
      }
      return;
    }
    const [, prefix, name, ext] = match;
    const index = !name, updates = name === "updates";
    if ((index && ext === "txt") || prefix) {
      url.pathname = index ? "/sitemap.xml" : path.replace(/^\/quran/, "");
      return Response.redirect(url.href, 301);
    }
    if (ext !== (index || updates ? "xml" : "txt") || name === "index")
      return new Response("Sitemap not found", {status:404});
    const data = await fetch(api + "/api/v1/sitemaps/" + (name || "index"), { headers: originHeaders });
    if (!data.ok) return new Response("Sitemap unavailable", {status:data.status});
    const sitemap = await data.json();
    const headers = {"Content-Type": (ext === "xml" ? "application/xml" : "text/plain") + "; charset=utf-8", "Cache-Control":"no-store"};
    const absolute = (path: string) => new URL(url.origin + path).href;
    if (ext === "txt") return new Response(sitemap.paths.map(absolute).join("\n") + "\n", {headers});
    const root = index ? "sitemapindex" : "urlset";
    const lines = index
      ? sitemap.paths.map((path: string) => "<sitemap><loc>" + xml(absolute(path)) + "</loc></sitemap>")
      : sitemap.entries.map((r: {path:string;modified?:string}) => "<url><loc>" + xml(absolute(r.path)) + "</loc>" +
        (r.modified ? "<lastmod>" + xml(r.modified) + "</lastmod>" : "") + "</url>");
    return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<' + root + ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      lines.join("\n") + "\n</" + root + ">\n", {headers});
  },
});
