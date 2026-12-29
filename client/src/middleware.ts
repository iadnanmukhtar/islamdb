import { notebookBase } from "./shared/notebook-path";
import { migrateWarshScript } from "./shared/mushaf-url";
import { readerHostRedirect, sitemapHostRedirect } from "./shared/site-brand";
import { bookRedirectHref, isPublicPage, readerAlias } from "./shared/book-redirect";
import { queryOriginHeaders } from "./shared/query-origin";
import { forwardProtocol } from "./shared/protocol-proxy";
import { apiOrigin } from "./shared/api-origin";
import { createMiddleware } from "@solidjs/start/middleware";
import rules from "./shared/crawler-rules.txt?raw";

const xml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function pageRedirect(target: URL, status = 301) {
  const otherHost = readerHostRedirect(target);
  return Response.redirect(otherHost || target, otherHost && !target.pathname.startsWith("/quran:") ? 302 : status);
}

export default createMiddleware({
  async onRequest(event) {
    const { request } = event;
    const url = new URL(request.url);
    const path = url.pathname;
    if (/^\/quran\/page(?:\/\d+)?\/?$/.test(path) && migrateWarshScript(url.searchParams))
      return pageRedirect(url);
    // The retired action endpoint accepted both query and form commands.
    if (/^\/(?:quran\/)?do(?:\/\d+)?\/?$/.test(path))
      return new Response(request.method === "HEAD" ? null : "Gone", { status: 410 });
    if (path.startsWith("/quran/api/")) return;
    if (path === "/mcp" || path === "/mcp/") return forwardProtocol(event);
    if (!["GET", "HEAD"].includes(request.method)) return;
    if (/^\/community\/media\/[a-f0-9]{32}$/.test(path))
      return Response.redirect(new URL("/api/v1" + path + url.search, url), 302);
    // Each reader origin keeps its own account, storage and install scope.
    const notebook = notebookBase(path);
    if (path === notebook + "/manifest.webmanifest") {
      const app = notebook + "/app";
      return new Response(request.method === "HEAD" ? null : JSON.stringify({
        id: app, name: "Notebook", short_name: "Notebook",
        start_url: app, scope: notebook, display: "standalone",
        related_applications: [{platform:"webapp", url:path, id:new URL(app, url).href}],
        file_handlers: [{
          action: app, name: "Markdown document",
          accept: {"text/markdown": [".md"]}, launch_type: "multiple-clients",
        }],
        theme_color: "#24355e", background_color: "#fafafa",
        icons: [192, 512].map(size => ({
          src: `/static/img/pwa/notebook-${size}.png`, sizes: `${size}x${size}`, type: "image/png",
        })),
      }), {headers: {"Content-Type": "application/manifest+json"}});
    }
    const alias = readerAlias(path, url.search);
    if (alias) return pageRedirect(new URL(alias.path, url), alias.status);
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
      const destination = request.headers.get("sec-fetch-dest");
      const attachment = path.startsWith("/blog/Attachments/");
      if (attachment || (!isPublicPage(path.replace(/\/+$/, "")) &&
          (!destination || ["document", "iframe", "empty"].includes(destination)) &&
          /^\/(?:quran\/(?:tafsir\/)?|tafsir\/)?[a-z][a-z0-9_-]*(?:[:/]|\.epub$|$)/.test(path) &&
          !/^\/(?:api|community|admin|blog|books|settings|help|notebook|bookmarks|_build|offline)(?:\/|$)/.test(path))) {
        const response = await fetch(api + "/api/v1/reader/book-redirect?path=" + encodeURIComponent(path), { headers: originHeaders }).catch(() => null);
        const resolution = response?.ok ? await response.json() : undefined;
        event.locals.bookRoute = { pathname: path, knownBook: resolution?.knownBook };
        const target = resolution?.path;
        if (target && target !== path && /^\/(?!\/)/.test(target)) {
          const canonical = new URL(bookRedirectHref(target, url.searchParams), url);
          return pageRedirect(canonical, attachment ? 302 : 301);
        }
      }
      const otherHost = readerHostRedirect(url);
      if (otherHost) return Response.redirect(otherHost, 302);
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
    const sitemapRedirect = sitemapHostRedirect(url);
    if (sitemapRedirect) return Response.redirect(sitemapRedirect, 301);
    const data = await fetch(api + "/api/v1/sitemaps/" + (name || "index"), { headers: originHeaders });
    if (!data.ok) return new Response("Sitemap unavailable", {status:data.status});
    const sitemap = await data.json();
    const headers = {"Content-Type": (ext === "xml" ? "application/xml" : "text/plain") + "; charset=utf-8", "Cache-Control":"no-store"};
    const absolute = (path: string) => new URL(url.origin + path).href;
    if (ext === "txt") return new Response(sitemap.paths.map(absolute).join("\n") + "\n", {headers});
    const root = index ? "sitemapindex" : "urlset";
    const lines = index
      ? sitemap.paths.filter((path: string) => !sitemapHostRedirect(new URL(path, url)))
        .map((path: string) => "<sitemap><loc>" + xml(absolute(path)) + "</loc></sitemap>")
      : sitemap.entries.filter((entry: {path:string}) => !readerHostRedirect(new URL(entry.path, url)))
        .map((r: {path:string;modified?:string}) => "<url><loc>" + xml(absolute(r.path)) + "</loc>" +
        (r.modified ? "<lastmod>" + xml(r.modified) + "</lastmod>" : "") + "</url>");
    return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<' + root + ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      lines.join("\n") + "\n</" + root + ">\n", {headers});
  },
});
