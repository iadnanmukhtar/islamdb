# IslamDB

IslamDB is a bilingual Quran and hadith study application. Its SolidStart and Bootstrap reader provides Quran contents, Mushaf pages, verse study, translations, tafsir, hadith collections, and Sharḥ commentary. The Express API reads the HadithDB MySQL corpus and uses Meilisearch for full-text search.

**UNDER HEAVY DEVELOPMENT**

## Run locally

Use Node.js 22.12 or newer and npm in both the project root and `client/`. The API loads domain modules from a sibling HadithDB checkout with its dependencies installed. It also needs access to a populated HadithDB MySQL database. For a different checkout location, set `HADITHDB_ROOT` to its absolute path.

The API reads settings from `~/.hadithdb/settings.json`. Set `ISLAMDB_SETTINGS` to use a different settings file, or `ISLAMDB_MYSQL_URL` to override the database connection. For full-text search, configure `MEILI_HOST` and `MEILI_SEARCH_KEY` for a populated index. The default index name is `islamdb_v1`.

From the repository root, install both sets of dependencies on first setup or after a lockfile changes.

```sh
npm ci
npm --prefix client ci
```

On macOS or Linux, use these commands from the repository root (requires Python 3 and `lsof`).

```sh
npm run start:all    # Build and start the API and reader in the background
npm run stop:all     # Shut down both, including leftovers from an earlier session
npm run restart:all  # Shut down, rebuild and start both
```

You can close VS Code after startup. Run `stop:all` when you want the servers off. Repeating `start:all` while both are running keeps the current build. Use `restart:all` to pick up changes. Server output goes to `var/services/servers.log`.

To run them separately, use `npm run build && npm start` for the API. In a second terminal, use `cd client && npm run build && HOST=127.0.0.1 PORT=3006 node .output/server/index.mjs` for the reader.

Open the [local reader](http://127.0.0.1:3006/). The frontend proxies API calls to port 3005 by default. Set `ISLAMDB_API_ORIGIN` on the frontend process to use another API server. Register the preview origin with the existing Google client ID to use account sign-in.

## Explore the reader

| Open | Try |
| --- | --- |
| [Hadith library](http://127.0.0.1:3006/) | Browse the three book shelves, filter by book, or open the masthead search. |
| [Quran contents](http://127.0.0.1:3006/quran) | Browse translation and tafsir covers, then open a surah, juz, or manzil. |
| [Quran 2:255](http://127.0.0.1:3006/quran:2:255) | Switch script and toggle Tajwid colors. Listen to the ayah, compare translations, open tafsir, and use the left and right arrow keys. The optional color edition loads a verse from Quran.com on first use. |
| [Mushaf page 1](http://127.0.0.1:3006/quran/page/1) | Select a word to open its ayah. |
| [Bukhari 1](http://127.0.0.1:3006/bukhari:1) | Read the chain and text, check grades and narrators, follow a Sharh link, and add a citation to the notebook. |
| [Mudhakkir](http://127.0.0.1:3006/quran/review) | Start a range such as 2:255-257, reveal a word or ayah, record a mistake, and grade recall. Signed-in scheduled reviews use the existing MySQL memorization scheduler. |
| [Notebook](http://127.0.0.1:3006/notebook) | Create two titled notes, link them with double brackets, check backlinks, and embed a passage using ![[quran:2:255]]. Guest notes stay on this browser. |
| [Community](http://127.0.0.1:3006/community) | Read an article or discussion. Signed-in tools include author profiles, following, email subscriptions, threaded replies, and the Markdown editor with passage insertion. Save draft and Publish perform real account actions. |
| [Sharḥ catalog](http://127.0.0.1:3006/books?sharh) | Browse Sharḥ works and open their source-book outlines. |

## Offline reading and account data

The service worker precaches application assets and an offline shell. Dexie keeps up to 5,000 public JSON resources, evicting the least recently used first. Previous and next passages and related commentary prefetch during idle time. The public resource limit is independent of account-scoped note drafts and practice records.

Signed-in notes use MySQL through the existing notebook domain model. Accounts that previously migrated their notebook to Google Drive retain their Drive-backed notes. A version conflict keeps the local draft and lets the reader keep both versions. Signed-in scheduled reviews reuse the server-issued attempt token on retry. Custom range practice has its own idempotent MySQL log, created on the first authenticated practice write. Guest notes and reviews remain in the device workspace. Queries, private content, and Community feeds bypass the public offline cache.

## Source layout

Reader components live in `client/src/features/<feature>/`. SolidStart maps URLs through `client/src/routes/`. The navigation shell lives in `client/src/shell/`. Feature styles live beside their components. Shared interface styles, rendering, and data access live in `client/src/shared/`. See [AGENTS.md](AGENTS.md) for the style and script ownership map.

The Express API keeps queries and route handlers in `server/features/<feature>/`. The reader feature resolves public reading URLs and calls the Quran, hadith, Sharḥ, and library modules. `server/app.ts` mounts the routers and configures middleware.

## Verify changes

Run `npm test` from the root for the API tests. With the API and reader running at the addresses above, run the frontend type check and Playwright suite. The browser tests use the Chrome channel.

```sh
cd client
npm run check
npm test
```

## Project references

- [API and search setup](docs/PHASE-2.md) covers index configuration and synchronization.
- [MySQL schema](docs/MYSQL-SCHEMA.md) and the [URL compatibility matrix](docs/URL-COMPATIBILITY.md) document the migration from HadithDB.
