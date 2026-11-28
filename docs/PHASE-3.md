# Phase 3 reader and study preview

Open [the library](http://127.0.0.1:3006/) on the Mac. The SolidStart server renders public pages on the first request. Browser navigation uses the same-origin JSON API. The Express process uses the existing MySQL database and the central Ubuntu search index.

## Review

| Open | Try |
| --- | --- |
| [Hadith library](http://127.0.0.1:3006/) | Browse the three book shelves, filter by book, or open the masthead search. |
| [Quran contents](http://127.0.0.1:3006/quran) | Browse translation and tafsir covers, then open a surah, juz, or manzil. |
| [Quran 2:255](http://127.0.0.1:3006/quran:2:255) | Switch script, vowel marks, and Tajwid colors. Listen to the ayah, compare translations, open tafsir, and use the left and right arrow keys. The optional color edition loads a verse from Quran.com on first use. |
| [Mushaf page 1](http://127.0.0.1:3006/quran/page/1) | Select a word to open its ayah. |
| [Bukhari 1](http://127.0.0.1:3006/bukhari:1) | Read the chain and text, check grades and narrators, follow a Sharh link, and add a citation to the notebook. |
| [Mudhakkir](http://127.0.0.1:3006/quran/review) | Start a range such as 2:255-257, reveal a word or ayah, record a mistake, and grade recall. Signed-in scheduled reviews use the existing MySQL memorization scheduler. |
| [Notebook](http://127.0.0.1:3006/notebook) | Create two titled notes, link them with double brackets, check backlinks, and embed a passage using ![[quran:2:255]]. Guest notes stay on this browser. |
| [Community](http://127.0.0.1:3006/community) | Read an article or discussion. Signed-in tools include author profiles, following, email subscriptions, threaded replies, and the Markdown editor with passage insertion. Save draft and Publish perform real account actions. |

## Run locally

From the project root, use two terminals. Keep the server connection from Phase 2 available.

```sh
npm ci
npm run build
npm start
```

```sh
cd client
npm ci
npm run build
HOST=127.0.0.1 PORT=3006 node .output/server/index.mjs
```

The frontend defaults to the API at http://127.0.0.1:3005. Set ISLAMDB_API_ORIGIN on the frontend process when using another API host. Account sign-in uses the existing Google client ID and requires the preview origin to be registered for that client.

## Persistence and verification

The service worker precaches application assets and an offline shell. Dexie keeps up to 5,000 public JSON resources, evicting the least recently used first. Previous and next passages and related commentary prefetch during idle time. The public resource limit is independent of account-scoped note drafts and practice records.

Signed-in notes use MySQL through the existing notebook domain model. Accounts that previously migrated their notebook to Google Drive retain their Drive-backed notes. A version conflict keeps the local draft and lets the reader keep both versions. Signed-in scheduled reviews reuse the server-issued attempt token on retry. Custom range practice has its own idempotent MySQL log, created on the first authenticated practice write. Guest notes and reviews remain in the device workspace. Queries, private content, and Community feeds bypass the public offline cache.

Run the backend tests with `npm test` at the root. With the local API and production frontend running, run `npm run check` and `npm test` in `client`. The browser tests use installed Chrome and simulate private writes in an isolated browser context.
