import { cacheReaderHtml } from "./shared/corpus-html.server";
import { createHandler, StartServer } from "@solidjs/start/server";
declare const __READER_STYLESHEETS__: string[];

const hub = process.env.ISLAMDB_WEBSUB_HUB;
const origin = process.env.ISLAMDB_PUBLIC_ORIGIN;
const topic = origin && new URL("/feed.atom", origin).href;

const render = createHandler(
  () => (
    <StartServer
      document={(p) => (
        <html lang="en">
          <head>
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

export default cacheReaderHtml(render);
