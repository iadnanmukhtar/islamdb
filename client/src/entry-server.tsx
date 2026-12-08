import { communityFilterConcurrency, communityFiltersBusy } from "../../shared/community-filter-capacity";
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
            <script async crossorigin="anonymous"
              src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adSensePublisher}`} />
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
            <div id="app">{p.children}</div>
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
  if (typeof html !== "string" || !html.startsWith("<!DOCTYPE html>") && !html.startsWith("<!doctype html>")) return html;

  // Generate timing in the current request, including when the HTML came from cache.
  const agent = globalThis as typeof globalThis & { islamdbBrowserTimingHeader?: () => string };
  const header = agent.islamdbBrowserTimingHeader?.();
  return header ? html.replace("</head>", () => header + "</head>") : html;
});
