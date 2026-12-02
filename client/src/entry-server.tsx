import { createHandler, StartServer } from "@solidjs/start/server";
declare const __READER_STYLESHEETS__: string[];

export default createHandler(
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
            <link rel="manifest" href="/manifest.webmanifest" />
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
