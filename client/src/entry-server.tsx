import { addTiming, timingHeader } from "../../shared/request-timings";
import { adSensePublisher } from "./shared/below-content-ad";
import { cacheReaderHtml } from "./shared/corpus-html.server";
import { createHandler, StartServer } from "@solidjs/start/server";
import { eventHandler } from "vinxi/http";

declare const __READER_STYLESHEETS__: string[];

const hub = process.env.ISLAMDB_WEBSUB_HUB;
const origin = process.env.ISLAMDB_PUBLIC_ORIGIN;
const topic = origin && new URL("/feed.atom", origin).href;

const render = createHandler(
  () => (
    <StartServer
      document={(p) => (
        <html lang="en" data-canonical-hadith={String(process.env.ISLAMDB_CANONICAL_HADITH === "true")}
          data-site-analytics={process.env.GOOGLE_ANALYTICS_TAG_ID || undefined}
          data-quran-analytics={process.env.QURAN_GOOGLE_ANALYTICS_TAG_ID || undefined}
        >
          <head>
            <meta name="google-adsense-account" content={adSensePublisher} />
            <meta charset="utf-8" />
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
export default eventHandler(async event => {
  const start = performance.now();
  const html = await servePage(event);
  const timings = event.context.readerTimings;
  if (timings && !event.node.res.headersSent) {
    addTiming(timings, "document", performance.now() - start);
    // Nitro writes its own Server-Timing at response.end.
    event.node.res.setHeader("X-Reader-Timing", timingHeader(timings));
  }
  if (typeof html !== "string" || !html.startsWith("<!DOCTYPE html>") && !html.startsWith("<!doctype html>")) return html;

  // Generate timing in the current request, including when the HTML came from cache.
  const agent = globalThis as typeof globalThis & { islamdbBrowserTimingHeader?: () => string };
  const header = agent.islamdbBrowserTimingHeader?.();
  return header ? html.replace("</head>", () => header + "</head>") : html;
});
