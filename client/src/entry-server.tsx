import { alignStudyHero, positionInitialStudyHero } from "./features/quran/study-hero-scroll";
import { readerArticleCase } from "./shared/article-prefix.server";
import { communityFilterConcurrency, communityFiltersBusy } from "../../shared/community-filter-capacity";
import unauthorizedPage from "../public/access-errors/401.html?raw";
import forbiddenPage from "../public/access-errors/403.html?raw";
import { ReaderLoader } from "./shared/reader-loader.server";
import loaderStyles from "./shared/reader-loader.css?raw";
import { canStartReader } from "./shared/reader-startup";
import { apiOrigin } from "./shared/api-origin";
import { communityAccessCookie, isFilteredCommunityWall } from "../../shared/community-access";
import { getRequestEvent } from "solid-js/web";
import { notebookPath } from "./shared/notebook-path";
import { adSensePublisher } from "./shared/below-content-ad";
import { cacheReaderHtml } from "./shared/corpus-html.server";
import { createHandler, StartServer } from "@solidjs/start/server";
import { eventHandler, getRequestURL } from "vinxi/http";

declare const __READER_STYLESHEETS__: string[];

const hub = process.env.ISLAMDB_WEBSUB_HUB;
const origin = process.env.ISLAMDB_PUBLIC_ORIGIN;
const topic = origin && new URL("/feed.atom", origin).href;

const render = createHandler(
  () => (
    <StartServer
      document={(p) => (
        <html lang="en"
          data-site-analytics={process.env.GOOGLE_ANALYTICS_TAG_ID || undefined}
          data-quran-analytics={process.env.QURAN_GOOGLE_ANALYTICS_TAG_ID || undefined}
        >
          <head>
            <meta name="google-adsense-account" content={adSensePublisher} />
            <meta charset="utf-8" />
            <style innerHTML={loaderStyles} />
            <script innerHTML={`if ((${canStartReader.toString()})()) {
              const root = document.documentElement;
              root.setAttribute("data-reader-starting", "");
              setTimeout(() => {
                if (!root.hasAttribute("data-reader-starting")) return;
                root.setAttribute("data-reader-starting", "slow");
                // Leave server-rendered content accessible if the client bundle fails.
                setTimeout(() => root.removeAttribute("data-reader-starting"), 8000);
              }, 300);
            }`} />
            {!notebookPath.test(new URL(getRequestEvent()!.request.url).pathname) && <script async crossorigin="anonymous"
              src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adSensePublisher}`} />}
            <meta
              name="viewport"
              content="width=device-width, initial-scale=1"
            />
            <meta name="theme-color" content="#202e54" />
            <link rel="alternate" type="application/atom+xml" title="IslamDB recent publications" href="/feed.atom" />
            {hub && topic && <>
              <link rel="self" type="application/atom+xml" href={topic} />
              <link rel="hub" href={hub} />
            </>}
            {__READER_STYLESHEETS__.map(href => <link rel="stylesheet" href={href} />)}
            {p.assets}
          </head>
          <body>
            <ReaderLoader path={new URL(getRequestEvent()!.request.url).pathname} />
            <div id="app">{p.children}</div>
            {/\/(?:quran|passage):/.test(new URL(getRequestEvent()!.request.url).pathname) &&
              <script innerHTML={`(${positionInitialStudyHero.toString()})(${alignStudyHero.toString()})`} />}
            {p.scripts}
          </body>
        </html>
      )}
    />
  ),
  { mode: "async" },
);

const servePage = cacheReaderHtml(render);
let filteredWallRenders = 0;
export default eventHandler(async event => {
  const url = getRequestURL(event);
  const filteredWall = /^\/community\/?$/.test(url.pathname) &&
    (url.searchParams.has("tag") || url.searchParams.has("category"));
  const { req, res } = event.node;
  function accessPage(status: 401 | 403) {
    res.statusCode = status;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store");
    if (status === 401) res.setHeader("WWW-Authenticate", 'Bearer realm="Community"');
    return req.method === "HEAD" ? "" : status === 401 ? unauthorizedPage : forbiddenPage;
  }
  if ((req.method === "GET" || req.method === "HEAD") && isFilteredCommunityWall(url)) {
    const proof = req.headers.cookie?.split(";").map(cookie => cookie.trim())
      .find(cookie => cookie.startsWith(communityAccessCookie + "="));
    const headers = new Headers();
    if (proof) headers.set("Cookie", proof);
    if (req.headers.authorization) headers.set("Authorization", req.headers.authorization);
    if (!proof && !req.headers.authorization) return accessPage(401);
    const check = await fetch(apiOrigin() + "/api/v1/login/community-access", { headers, redirect: "error" });
    if (check.status === 401 || check.status === 403) return accessPage(check.status);
    if (check.status !== 204) throw new Error("Community session check unavailable");
    res.setHeader("Cache-Control", "private, no-store");
  }
  if (filteredWall && filteredWallRenders >= communityFilterConcurrency) {
    event.node.res.statusCode = 503;
    event.node.res.setHeader("Retry-After", "5");
    event.node.res.setHeader("Cache-Control", "no-store");
    return communityFiltersBusy;
  }
  if (filteredWall) filteredWallRenders++;
  let html;
  try { html = await servePage(event); }
  finally { if (filteredWall) filteredWallRenders--; }
  if (res.statusCode === 401 || res.statusCode === 403) return accessPage(res.statusCode);
  if (typeof html !== "string" || !html.startsWith("<!DOCTYPE html>") && !html.startsWith("<!doctype html>")) return html;

  html = readerArticleCase(html);
  // Generate timing in the current request, including when the HTML came from cache.
  const agent = globalThis as typeof globalThis & { islamdbBrowserTimingHeader?: () => string };
  const header = agent.islamdbBrowserTimingHeader?.();
  return header ? html.replace("</head>", () => header + "</head>") : html;
});
