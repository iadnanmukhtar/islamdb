# IslamDB

IslamDB powers [Quran Unlocked](https://quran.islamunlocked.com/quran) and [Ḥadīth Unlocked](https://hadithunlocked.com/). Read the Quran and hadith in Arabic and English, compare translations and commentaries, and keep notes linked to the passages you study.

[My Notebook](#my-notebook) · [Quran](#read-and-listen-to-the-quran) · [Hadith and library](#explore-hadith-and-the-library) · [Architecture](#architecture) · [How caching works](#how-caching-works) · [Run locally](#run-locally)

## My Notebook

Select the note icon beside an ayah, hadith, or passage of tafsir to write about it. You can also start a general note in [My Notebook](https://hadithunlocked.com/notebook). Sign in to save notes to your account and search them by source, text, or tag.

- Type `bukhari:1` or `quran:17:18-20` on its own line and press Enter to insert the passage and its citation.
- Link to another note with `[[Note title]]`. Backlinks show which notes refer to the one you’re reading.
- Use the Markdown editor to add footnotes and callouts, find and replace text, or navigate long notes by heading. Connect Google Drive to upload images and attach files.
- Download a note as Markdown, print it, save it as a PDF through the print dialog, or export the notebook as a ZIP file.

When you share a note, anyone with the link can read the latest saved version and see your name and profile image. You can revoke the link at any time. Put a private comment such as `%% Check this citation %%` on its own line to leave it out of shared and printed copies. The Markdown download keeps it.

## Read and listen to the Quran

Find your place by surah, juz, manzil, or page number. [Open the Mushaf](https://quran.islamunlocked.com/quran/page/2) to read one page at a time or two facing pages in full screen. Choose Uthmani, Indo-Pak, or Warsh script. Select a word to focus on its ayah, then choose **Play** to listen. You can change the reciter and playback speed.

In [Study](https://quran.islamunlocked.com/quran/1/1), read the Arabic alongside a translation, look up word meanings and roots, and find similar ayat or recurring phrases. Try [comparing translations of Al-Anʿām 6:82](https://quran.islamunlocked.com/quran/translations/quran:6:82) or [reading tafsir on Al-Baqarah 2:143](https://quran.islamunlocked.com/quran/tafsir/mokhtasar/quran:2:143). You can switch commentators without losing your place.

### Memorization with Mudhakkir

In [Practice](https://quran.islamunlocked.com/quran/page/8?memorize), hide the words on a Mushaf page and recite from memory. Reveal a word or an ayah for a hint, or listen to the selected ayah.

Sign in to [Mudhakkir](https://quran.islamunlocked.com/quran/review) to set a starting level for an ayah, page, or surah and review what’s due. Grade your recall as **Again**, **Hard**, **Good**, or **Easy**. Your answers help schedule the next review. You can adjust the number of ayahs, the time available, and your target retention. See the [memorization guide](https://hadithunlocked.com/help/mudhakkir).

## Explore hadith and the library

Start with the Sunnah of the Day or [browse the shelves](https://hadithunlocked.com/books) for hadith collections, history, sirah, Quran editions, translations, and commentaries. Where available, you can download a book as JSON or EPUB, or read the EPUB in your browser.

Open [Sahih al-Bukhari](https://hadithunlocked.com/bukhari) to browse its chapters or go straight to [Bukhari 1](https://hadithunlocked.com/bukhari:1). A report can include the chain of narrators, grades attributed to individual scholars, and links to similar reports. Follow a **Sharḥ** link to read a scholar’s explanation, or [browse the commentaries](https://hadithunlocked.com/books?sharh) by collection.

Type a reference in the search box to jump to a passage. If you remember only a phrase, search in Arabic or English and narrow the results by collection, book, or category. Results link back to the source and can include published Community writing.

## Save and share your work

[My Bookmarks](https://hadithunlocked.com/bookmarks) groups saved reading positions, passages, commentaries, and posts by type. When you’re offline, the reader can reopen Quran passages, catalogs, and tables of contents already stored in that browser.

In [Community](https://hadithunlocked.com/community), follow authors, discuss a passage, post a reflection, or write an article. The article editor saves drafts as you write. The [Blog](https://hadithunlocked.com/blog) features selected articles. You can also share a passage as text, a link, or a bilingual image where supported.

Sign in with Google to manage your account. In [My Settings](https://hadithunlocked.com/settings), choose translations, tafsirs, and reciters, manage email subscriptions, and connect Google Drive to import notes or keep Markdown copies of posts and articles.

Authorized editors can correct texts, headings, book details, narrator chains, and grades in the reader. The Administration page manages shared records such as book aliases, narrators, and graders.

## Architecture

Two TypeScript services run on Node.js.

- The **reader** uses SolidStart to render HTML on the server. SolidJS makes the page interactive in the browser, and Solid Router handles navigation between passages.
- The **API** uses Express 5 to resolve references, assemble passages, and handle accounts, notes, reviews, and Community posts. MySQL holds the source texts and application records. Meilisearch indexes the corpus and published Community writing.

The browser calls `/api/v1` on the reader’s origin. The [reader proxy](client/src/shared/reader-api-proxy.ts) forwards requests to the API. During server rendering, the reader calls the API directly.

| Interface | Example |
| --- | --- |
| [Reader API](server/features/reader/routes.ts) | `GET /api/v1/pages/bukhari:1` returns the report and related material. The reader adds `?similar=defer` to load similar reports separately. |
| [Search API](server/features/search/routes.ts) | `GET /api/v1/search?q=mercy` returns matching excerpts and links. |
| [Model Context Protocol](https://hadithunlocked.com/mcp-server) | Assistants use read-only library tools over JSON-RPC at `POST /mcp`. The default local endpoint is `http://127.0.0.1:3006/mcp`. Use `lookup_quran_surah_introduction` with either `query` to find introductions or `surah` (1–114) to read one. Pass each `next_offset` as `offset` until it is null. |
| Publications | `/feed.atom` lists new publications. Each site has its own `/sitemap.xml`. |

## How caching works

**The reader can return a finished HTML page without rendering it again.** The API also caches the JSON used to build that page. A new render can reuse the JSON even when there’s no saved HTML.

The [December 8, 2026 production checks](RELEASE_NOTES.md#2026-12-08--commentary-reader-cache-optimizations-c347cf3) measured time to first byte (TTFB) for two public pages on revision `c347cf3`.

| Page | HTML cache miss | Confirmed HTML hit |
| --- | ---: | ---: |
| [Tafsir Mokhtasar on Quran 2:255](https://quran.islamunlocked.com/quran/tafsir/mokhtasar/quran:2:255) | 1.00 s | 428 ms |
| [Ibn Hajar on Bukhari 1](https://hadithunlocked.com/sharh/bukhari-ibnhajar/bukhari:1) | 2.03 s | 456 ms |

On both hits the response began in under half a second. TTFB excludes the rest of the download and the time the browser takes to make the page interactive. Timings vary with the page, network, and server load.

### Follow a request through the cache

Both services use the same SQLite file, `cache/reader.sqlite` under `publication.stateDir`. The cache stores compressed HTML and JSON under separate keys.

1. **Look up the page.** On an anonymous GET for `/bukhari:1`, the [HTML handler](client/src/shared/corpus-html.server.ts) looks up the document by reader build, origin, and address. On a hit it decompresses and returns the HTML. Routing checks may still run, but the reader skips the API calls for page data and the SolidStart render.
2. **Look up the JSON.** On a miss, the reader asks for `/api/v1/pages/bukhari:1?similar=defer`. The [API cache](server/http/readerCache.ts) can return the complete response without reassembling the report. When the browser sends a matching ETag in `If-None-Match`, the API can return HTTP 304 from metadata alone, without reading or decompressing the body.
3. **Assemble missing data.** On a JSON miss, the API can still reuse parts such as a book outline. It can read [hadith grades](server/features/hadith/gradeIndex.ts) from the main Meilisearch index when no grade updates are pending. For [Quran and tafsir rows](server/features/quran/indexedPassages.ts), it checks the source revision. MySQL supplies missing local records. IslamDB [retired the separate reader index](RELEASE_NOTES.md#2026-12-11--retire-the-optional-reader-index-5e1130d) on December 11.
4. **Save the result.** The reader and API track [source dependencies](shared/reader-body-tags.ts). Editing a hadith invalidates the affected JSON and HTML while unrelated entries stay available. Before saving, the cache checks for edits that occurred during the render so it can discard stale results.

When you follow a link within the app, the browser can skip the document request entirely. If it already has fresh JSON in IndexedDB or the HTTP cache, it can also skip the trip to the API. [After page load](client/src/entry-client.tsx), the reader fetches missing navigation and catalog data in the background.

### Why a busy cache can still serve hits

- [SQLite runs in write-ahead logging mode](server/http/corpusStore.ts). A separate read-only connection can serve committed pages while a write waits for a lock.
- [Concurrent requests](server/http/corpusCache.ts) for the same missing page can share one render. The reader can send the result while it compresses and saves the page in the background. Each process limits this work to 32 responses and 16 MiB. If another response would exceed either limit, it waits for the write.
- The cache batches access timestamps and updates only recently used keys. If an older entry lacks a stored ETag, the API calculates it and saves it in the background. In a [local test with the writer held for 500 ms](RELEASE_NOTES.md#serve-warm-reader-data-while-cache-maintenance-waits), these changes cut the time for 24 warm API reads from 507 ms to 2 ms.

If the [writer queue](server/http/corpusWriterQueue.ts) fills up, the API can run up to four extra page or search loads per process directly from the source. A new uncached HTML request can receive HTTP 503 with `Retry-After: 5` while cached pages remain available.

### What stays cached

| Content | Server | Browser |
| --- | --- | --- |
| Reserved JSON, including catalogs, tables of contents, Quran text, the default Khattab translation, and audio metadata | Stays outside the temporary cache budget until invalidated or replaced. | The [reader](client/src/shared/data.ts) keeps eligible responses in IndexedDB and normally revalidates them after five minutes. The latest Community and Blog lists revalidate on each use. |
| Sunnah of the Day | The shared selection changes at 05:00 UTC. | A saved selection is reusable for the same day. |
| Other cacheable public JSON and eligible HTML | Up to three hours. Temporary HTML and JSON share a 2 GiB budget for compressed bodies. The cache can evict the least recently used entries sooner. | The private HTTP cache can reuse them for one hour. Search results and suggestions require revalidation. |
| Personal data and requests for fresh data in Edit mode | Bypass shared response storage. | Responses use `no-store`. |

The HTML cache skips requests with cookies or authorization, most query strings, and private pages. Only successful, complete documents on supported routes qualify. [Asset headers](client/app.config.ts) control browser and CDN reuse of scripts, styles, fonts, and images. The [service worker](client/pwa/sw.ts) keeps the offline page and its assets available if the network fails.

Change [content assignments](shared/cache-policy/reader-cache-policy.json) to choose a retention policy. Edit [cache settings](shared/cache-policy/reader-cache-settings.json) for capacity, the pinned translation, browser revalidation, warmup, and offline assets. Rebuild and restart both services together after changing either file.

### Check a response locally

With [both services running](#run-locally), use curl 8 to request the same page a few times. Use a GET without cookies. A HEAD request skips the HTML cache.

```sh
page='http://127.0.0.1:3006/sharh/bukhari-ibnhajar/bukhari:1'
for attempt in 1 2 3
do
  curl -sS -o /dev/null -w '%{http_code} %header{x-reader-html-cache} TTFB %{time_starttransfer}s\n' "$page"
  sleep 1
done
```

`X-Reader-HTML-Cache` reports `miss` for a render, `coalesced` for a request that shared an in-progress render, and `hit` for a stored document. The first request may already be a hit. Near capacity, the cache may record only the key on the first miss so that one-off requests don’t displace frequently read pages.

Check JSON separately on the API port. This example sends back the ETag from the first response.

```sh
api='http://127.0.0.1:3005/api/v1/pages/quran:2:255'
etag=$(curl -fsS -o /dev/null -w '%header{etag}' "$api")
curl -sS -D - -o /dev/null -H "If-None-Match: $etag" "$api"
```

Look for HTTP 304 and `Server-Timing: reader-validated`. On a normal GET, `X-Reader-Retention` identifies the policy (`static`, `daily`, or `lru`). A timing such as `reader-miss, reader-hit` can mean the API rebuilt the page using a cached part. Use `X-Reader-HTML-Cache` on the document request to confirm a full HTML hit.

## Run locally

You’ll need Node.js 22.12 or later, npm, and a development copy of the MySQL database with the corpus already loaded. Full-text search requires Meilisearch. The background launcher for macOS and Linux also needs Python 3 and `lsof`.

### Install and configure

From the repository root on a fresh checkout, install both sets of dependencies and create a private settings file.

```sh
npm ci
npm --prefix client ci
cp -n settings.example.json settings.json
chmod 600 settings.json
```

Git ignores `settings.json`. Both services read it at startup. Use an absolute path for `ISLAMDB_SETTINGS` if you keep the file elsewhere. The API starts in the repository root and the reader starts in `client/`.

| Setting | What to configure |
| --- | --- |
| `mysql.connection` | Set `host`, `database`, `user`, and `password`, or supply `ISLAMDB_MYSQL_URL`. Pool options such as `connectionLimit` and `queueLimit` belong directly under `mysql`. |
| `search.meilisearch` | Set `host` and `searchKey` for queries. Set `writeKey` for indexing and direct document lookups. The index name must start with `islamdb_` and defaults to `islamdb_v1`. |
| `search` | `itemsPerPage` sets the default page size for search results and book headings. `batchSize` and `timeoutMs` control indexing batches and Meilisearch request timeouts. |
| `server` | Defaults to `127.0.0.1`, API port `3005`, and reader port `3006`. Use `apiOrigin` or `ISLAMDB_API_ORIGIN` to point the reader at another API. |
| `publication` | Both services must resolve `stateDir` to the same directory for shared caching. Use an absolute path or keep the default `~/.islamdb`. Set `publicOrigin` and `websubHub` for the feed as needed. |

The [settings loader](scripts/config.ts) lists environment overrides. For sign-in, register your local reader origin with the configured Google client. The [example settings](settings.example.json) also cover Google Drive, SMTP notifications, and optional translation providers. Some works use Tafsir.app for commentary. Quran.com provides the default Tajwid text endpoint and a fallback for missing manzil boundaries.

### Start the services

```sh
npm run start:all
```

Open [the local reader](http://127.0.0.1:3006). The launcher builds and starts both services in the background and writes to `var/services/servers.log`. If both services are already running under the launcher, `start:all` keeps the existing build. Use `npm run restart:all` to rebuild and restart, or `npm run stop:all` to stop both.

For development in separate terminals, run `npm run dev` at the root for the API and `npm --prefix client run dev` for the reader. The development API restarts when its source files change. Stop the background services first if they use the same ports.

Run `npm run check:dictionary` to compare the Quran Dictionary’s canonical links, paginated āyāt and highlights with the configured corpus. This check reads the database without modifying it.

`GET /api/v1/health` checks that the API process responds. Open a passage to check the corpus and submit a search to check Meilisearch.

### Logs

Change these keys under `logging` and restart the affected service.

| Key | Default | What it records |
| --- | --- | --- |
| `emitReaderCacheTimings` | `true` | Requests still running after five seconds, time spent waiting for SQLite or rendering, and slow background writes. Match events by `requestId`. |
| `emitCacheMisses` | `false` | API rebuild attempts and eligible HTML cache misses. |
| `emitSlowQuery` | `3000` | SQL and Meilisearch operations at or above the threshold in milliseconds. Use `0` for every instrumented query or `false` to disable. SQL timing starts after pool checkout. |
| `emitRuntimeMemory` | `true` | Memory usage at startup and every 30 seconds. Compare samples from the same process ID. |
| `emitMcpRequests` | `true` | MCP tool, search terms when available, duration, and outcome. |

### Reindexing Meilisearch content

Check the configured index before running a command that writes to it. For the first build or a full refresh, `npm run sync:search` builds a staging index and swaps it into place. Use `npm run sync:search -- --sample` for a separate sample index.

To refresh book priority on an existing index, run `npm run sync:search -- --book-ordinals --dry-run` to count changes, then `npm run sync:search -- --book-ordinals`. This patches only existing documents with a known book ordinal and places `bookOrdinal:asc` after word coverage, typo tolerance, proximity and exactness, ahead of field and word position. Rerun after changing ordinals or upgrading a writer that still replaces documents without them. Invalidate the reader’s search cache on the serving host after the update.

When upgrading from separate `virtual_*` documents, run a full sync with the new code. Incremental runs alone leave old copies and the previous search settings in place. If space permits, build under a fresh `ISLAMDB_SEARCH_INDEX` and switch the API and index writers to that name together.

Check the current index lock with `npm run sync:search -- --status`. This only reads MySQL. If an admin update has the lock, put `--wait-for-edits` first to wait in the terminal. The command reports the job every 15 seconds and proceeds when it acquires the lock. It exits if another rebuild or an unidentified writer holds the lock.

To reuse the existing name on a volume with limited space, deploy the matching API and writers together during a maintenance window. Run the following command with the exact configured index name.

```sh
npm run sync:search -- --wait-for-edits --drop-first islamdb_v1
```

**This deletes the serving index.** The command acquires the rebuild lock, applies settings to a staging index, waits for its first batch and reads back a document before deleting the old index. Search can be unavailable for the rest of the build. MySQL stays intact, but there is no immediate rollback after deletion. If the build fails before the swap, fix the reported error and rerun the command. If a swap was already submitted, inspect its outcome first.

The terminal shows counts by source and overall after Meilisearch confirms each group of batches. Long waits show the pending task ID every 30 seconds. Wait for `Published islamdb_v1` before checking search.

A hadith uses `record_<hadithId>` for its text and grades. For example, `bukhari:1` and `riyad:1` both identify `record_95542`. Linked records carry the public aliases in `book` and exact references in `references`. Each entry in `virtualReferences` has its own `id`, `book`, `num`, `title`, `notes.ar` and `notes.en`. Numbers are strings, including suffixes and ranges. Multiple entries in one book stay separate. Notes retain their original formatting, including the distinction between null and empty text. A hidden source contributes only its public collection locations.

Search uses `normalized_text` for the shared body of a linked report. Its original title, reference and notes are searchable through `sourceText.<alias>`, and each compilation has its own `virtualText.<alias>` array. A mixed book selection searches only those books’ annotations. Exact references use the indexed numbers first. If a bare number is missing, search uses the same lettered or hyphenated fallback as the reader.

Bulk builds, targeted updates and admin saves reload every public placement of each affected report from SQL before replacing the document. For maintenance scripts use `indexDocumentsById` in `server/features/search/indexDocuments.ts` with the source IDs, or `buildIndexDocuments` for complete rows from `indexSources`. Calling `toDocument` directly with a hadith that lacks a placement lookup will fail. The grade backfill patches only grade fields.

For an existing index, `npm run reindex:search` runs a single scan of the last seven days of timestamped SQL changes. It updates changed documents and checks that the submitted tasks finish successfully. Even a dry run needs the configured write key to compare documents. Choose the scope you need.

```sh
npm run reindex:search -- --days 7 --dry-run
npm run reindex:search -- --source commentary --days 2
npm run reindex:search -- --book bukhari
npm run reindex:search -- --source article --book community
npm run reindex:search -- --source record --id 12345
npm run reindex:search -- --source virtual --id 14323
```

`--book` takes a database alias. The Community example checks published articles and eligible short posts. `--id` takes a SQL primary key and can remove a deleted or ineligible record from the index. `--source virtual --id` takes the placement’s SQL ID and refreshes its previous and current source documents. Use `--source virtual --book riyad` to reconcile a whole collection, including removed placements. A timestamp scan cannot discover a deleted row on its own. For bulk changes without timestamps, refresh the affected books or run a full sync. For older indexes, `npx tsx scripts/backfill-hadith-grades.ts` adds grades to existing hadith documents that lack `primaryGrade` and skips completed documents on rerun.

## Source layout

| Directory | What’s there |
| --- | --- |
| [client/src](client/src/) | SolidStart routes, the navigation shell, feature components and styles, and shared reader code. |
| [server/features](server/features/) | API routes, queries, and services grouped by feature. [server/app.ts](server/app.ts) mounts the routers. |
| [server/http](server/http/) and [shared](shared/) | SQLite cache, response headers, content policies, and shared rules for URLs and invalidation. |
| [packages/quran-review-core](packages/quran-review-core/) | Quran review scheduling and tests. Both services resolve the package locally. |
| [scripts](scripts/) | Configuration, service management, indexing, and release checks. |

Parts of the API, MCP resources, and Quran review code come from the retired HadithDB project by iadnanmukhtar. Original asset license notices accompany the files. The [MySQL schema](docs/MYSQL-SCHEMA.md), [URL compatibility matrix](docs/URL-COMPATIBILITY.md), and [migration notes](docs/PHASE-2.md) provide historical context.

## Verify changes

From the repository root, run the server and review tests, the reader type check, and the Playwright suite.

```sh
npm test
npm --prefix client run check
npm --prefix client test
```

The browser tests need Chrome and both services running. They use `http://127.0.0.1:3006` unless you set `ISLAMDB_TEST_READER`.

To check a committed revision, run `npm run test:deploy` for `HEAD` or `npm run test:deploy -- <commit>`. The script builds a temporary copy from Git, checks the reader and API on loopback, then simulates an API startup error to verify that the checks catch it. This excludes uncommitted changes.
