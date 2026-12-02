import { createMiddleware } from "@solidjs/start/middleware";
import rules from "./shared/crawler-rules.txt?raw";

const xml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default createMiddleware({
  async onRequest({request}) {
    if (!["GET", "HEAD"].includes(request.method)) return;
    const url = new URL(request.url);
    const path = url.pathname;
    const api = process.env.ISLAMDB_API_ORIGIN || "http://127.0.0.1:3005";
    if (path === "/feed.atom") {
      const upstream = await fetch(api + "/api/v1/publications/feed?origin=" + encodeURIComponent(url.origin), {method:request.method});
      return new Response(upstream.body, {status:upstream.status, headers:{
        "Content-Type": upstream.headers.get("content-type") || "application/atom+xml", "Cache-Control":"no-store",
      }});
    }
    if (path === "/robots.txt")
      return new Response(rules.trimEnd() + "\n\nSitemap: " + url.origin + "/sitemap.xml\n", {
        headers: {"Content-Type":"text/plain; charset=utf-8"},
      });
    const match = /^(\/quran)?\/sitemap(?:-([\w-]+))?\.(xml|txt)$/.exec(path);
    if (!match) return;
    const [, prefix, name, ext] = match;
    const index = !name, updates = name === "updates";
    if ((index && ext === "txt") || prefix) {
      url.pathname = index ? "/sitemap.xml" : path.replace(/^\/quran/, "");
      return Response.redirect(url.href, 301);
    }
    if (ext !== (index || updates ? "xml" : "txt") || name === "index")
      return new Response("Sitemap not found", {status:404});
    const data = await fetch(api + "/api/v1/sitemaps/" + (name || "index"));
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
