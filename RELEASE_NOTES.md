# Reader release notes

## 2026-12-07 · Reader SQL load and settings consolidation · Unreleased

### Reader redirect lookup and request timings

The API publishes historical alias prefixes and visible translation aliases to `reader-book-redirects-v1.json` in the shared publication state directory during catalog initialization and refresh. The reader loads each file revision once and resolves document redirects locally. Atomic replacement lets a running reader pick up edits. When the file is unavailable, the reader uses the existing redirect API.

Corpus documents expose `X-Reader-HTML-Cache` for eligible cache lookups and `X-Reader-Timing` for document handling, SQLite lookup, decoding, rendering, and server-side API and outline fetches as applicable. Host and book redirects expose their lookup duration in the latter header. Reader API responses and suggestions expose `Server-Timing` with API duration, MySQL acquisition and query time, and applicable cache measurements. Suggestions also report Meilisearch round-trip and engine time, and the reader proxy reports its own upstream duration. The numeric description on an aggregated metric is its call count. Durations can overlap. Requests reaching the existing five-second reader warning also report measurements at completion or disconnect.

On an isolated compiled reader, a cold HTML request to `/ibnrajab50/1/1` made three data requests, including two heading outlines. The warm request made zero data or redirect requests and still served the passage after its API connection was removed. Translation chapter redirects retained HTTP 302 and the query string. Replacing the catalog activated a historical alias without restarting the reader and returned HTTP 301. A proxied search for “mercy” returned ten suggestions with separate engine, API, and proxy timings. Production latency and error rates remain to be measured after deployment.

### Restart page served by IslamDB

Both nginx hosts serve the restart page, stylesheet, logo, and fonts from IslamDB’s static deployment while the reader is offline. The page retries the current URL after 30 seconds or when the visitor selects **Try again now**.

For rollout, run `sudo sh deploy/nginx/install-restart-page.sh` from the release checkout before enabling the updated `deploy/nginx/reader-host-routing.patch` and reloading nginx. An isolated nginx outage test verified HTTP 503, `Retry-After: 30`, `Cache-Control: no-store`, and successful static asset requests on both hosts.

### Quran and Hadith reader host routing

The nginx deployment patch delegates page-domain redirects to the reader. Both domains can serve their own build files and service worker. Cross-domain page redirects use HTTP 302 and preserve the path and query string. Plain HTTP upgrades to HTTPS on the requested host before page routing.

Verified by applying the patch to a copy of the active nginx configuration and running the patched reader virtual hosts on an isolated loopback listener against the production reader upstream. Both redirect directions, the Quran root and privacy page, and direct HTTP 200 responses for a compiled bundle and service worker on both hosts passed. Production rollout is pending.

### Legacy book and Tafsir shortcuts

Bare Sharḥ and translation aliases now return temporary HTTP 302 redirects to their book contents pages. Valid Tafsir subsection shortcuts bypass the old cached page and return HTTP 302 to the parent passage URL, preserving the query string. Tafsir Juz links now open the commentary entry containing the first ayah of the Juz. For Baghawī, Juz 2 opens the entry for 2:138–143 with 2:142 selected.

Verified on the local reader with HTTP redirect and invalid-subsection checks, and by following the Baghawī Juz 2 contents link in Chrome.

### Quran translation contents and surah links

Opening a translation at `/quran/:alias` shows its searchable table of contents with Surahs selected and Book details collapsed. Surah links at `/quran/:alias/:surah` redirect to section 1 of the same translation in Quran Study. Direct requests receive HTTP 302 and retain their query string.

Verified locally in Chrome at 390px and 1280px, including the book details disclosure and all 114 surahs. A Playwright regression checks the HTTP redirect, contents links, and navigation from a Study breadcrumb with a non-default translation.

### Fewer database reads on cold pages

During the December 7 incident, public Hadith and Quran page requests returned HTTP 503 as the API’s MySQL queue and the tafsir read queue filled. This release reduces the database work required when a page must be built.

Hadith detail pages reuse the narrator list from the metadata query, with a basic narrator lookup as a fallback. They skip a source-links query whose results are used by MCP and avoid constructing editor classification options for each displayed report. MCP continues to load the source links. Local-source tafsir pages reuse the chapter membership loaded for the current passage to find the first ayah and navigate to adjacent passages.

### Settings migration

| Location | Settings |
| --- | --- |
| `mysql` | `connectionLimit`, `queueLimit`, `charset`, `waitForConnections` |
| `mysql.connection` | Database connection details, including host, port, database name and credentials |
| `search` | `itemsPerPage`, `findSimilar`, `batchSize`, `timeoutMs` |
| `search.meilisearch` | `host`, `index`, `searchKey`, `writeKey` |

Deploy the updated API and indexing scripts before migrating the private production settings. They accept the previous top-level Meilisearch section, and the API still reads legacy nested MySQL queue and wait settings. Installations using `ISLAMDB_MYSQL_URL` for connection details should put all four MySQL pool and charset options in the `mysql` settings section. Existing Meilisearch environment overrides retain precedence. Restart the API after editing its settings.

The example configuration keeps the MySQL pool at six connections. Testing a larger production pool is a separate operational change. The tafsir allowance continues to use half the configured pool, rounded down, with a minimum of one concurrent SQL read.

### Verification

Local forced-fresh reads eliminated two SQL queries for Bukhari 1 and respectively two and three commentary queries for Muyassar 1:1 and 2:4. The complete serialized responses matched the previous revision for all three pages, Ibn Rajab §1.1 and the sampled MCP metadata. The server build and all 48 tests passed. Configuration checks covered the previous and new layouts, environment overrides and the effective MySQL pool options. Production 503 rates and reader latency still need measurement after deployment.

## 2026-12-07 · Google Analytics, AdSense, and daily Sunnah reminders · `1d40efb`

### Separate Google Analytics streams

Quran pages send page views to the Quran measurement stream, and general site pages use the Hadith stream. Moving between streams loads a new document so each page has one active tag. Local Chrome checks intercepted the outgoing page views on the homepage, in the Quran reader, and after browser Back, and confirmed the expected measurement ID for each visit.

### AdSense placement and ads.txt routing

Eligible public Quran and Hadith pages share one responsive AdSense placement below the main content and before the footer. Both use the publisher record in `client/public/ads.txt`. With the existing cross-domain routing, `hadithunlocked.com/ads.txt` must serve that file as plain text with HTTP 200. The Quran parent domain, `islamunlocked.com`, can redirect its exact `/ads.txt` path directly to the Hadith URL.

Local Chrome checks showed the test placement on a mobile Quran passage and a desktop hadith page, and confirmed its absence on Settings. On December 7, AdSense showed **Ready** for `hadithunlocked.com` and **Not found** for ads.txt. Chrome confirmed that nginx returned HTTP 404 at the Hadith URL. Production verification remains open for the file and the apex redirect.

### AdSense site verification

The shared reader publishes the AdSense account meta tag for site ownership verification. The responsive display unit requests ads below public reading content. Google checks seller authorization through a separate `/ads.txt` crawl. Confirmed the publisher meta tag in the live Hadith homepage HTML.

### Daily Sunnah reminder

The browser remembers which daily reminder it has shown. Opening another tab or returning with saved browser data keeps the dialog closed until the reminder changes. The Playwright regression test in `hadith-home.spec.ts` covers a second tab, restored browser storage, a changed reminder, and a subsequent reload.

## 2026-12-07 · Book catalog recovery after a failed admin check · `de9315e`

Opening `/books` could show `Unexpected token '<'` when nginx returned an HTML error page during its admin rate-limit check. If a public reader GET receives an HTML 5xx response with the admin rate-limit hint set, the browser now retries once under the ordinary limit and keeps the user's session. Writes, private endpoints, and permission denials are excluded from the retry. When an unsuccessful reader API response cannot be parsed as JSON, the reader reports the HTTP status.

Verified locally with five Chromium checks covering recovery, a failed retry, a write, a private request, and a permission denial. The client TypeScript check passed.

## 2026-12-07 · Reader cache admission and reclamation · `9d578aa`

Near the shared cache’s 8 GiB limit, the reader batches records of successful first visits. Those visits skip the SQLite body lease and compression. A repeat visit to the same cache key can qualify the response for storage. Concurrent requests in one process can share an in-flight render, including when the writer is busy. An intervening edit or generation change prevents a later request from joining the older render.

Under capacity pressure, the reader incrementally removes entries from older generations and expired leases without response bodies. It rechecks each entry before deletion to protect concurrent refreshes. This release requires no manual cache flush or schema migration.

In a local fixture with 300,000 cached bodies and simulated capacity pressure, 480 distinct first visits took 168 ms on the previous revision and 32 ms with this change. This measures cache overhead. Production page latency and disconnect rates require post-deployment measurement.

## 2026-12-07 · Reader cache rollback baseline · `d40090b`

**Rollback tag:** `reader-cache-baseline-2026-12-07`  
**Verified production commit:** `d40090be4f17aa9e9ae3d9ee0e5f9aa5a78fcf68`

Cold reader API requests can now generate a response when the shared SQLite cache writer is busy. Previously only HTML requests could do this, so a page could bypass the HTML cache and still stall on its underlying API request. Once the API data or HTML is ready, the request allows 250 ms for cache publication to finish. A slower write can complete in the background under the existing edit and generation checks.

### Production performance

Three-minute samples from December 7, US Central time. The baseline window ended at 6:58 a.m. These timings cover reader document requests observed by nginx.

| Site | Earlier median, around 6:39 a.m. | Baseline requests | Baseline median | Baseline 95th percentile | Baseline requests ≥5 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Quran | 5.710 s | 722 | 0.682 s | 1.995 s | 0 |
| Hadith | 5.578 s | 1,650 | 0.658 s | 1.533 s | 0 |

### Comparison and rollback

Run `git diff reader-cache-baseline-2026-12-07 -- server/http` to compare the current cache implementation, including local edits, against this release. For a code rollback, redeploy the verified commit above. The local tag identifies the source tree. Restoring it does not restore the SQLite cache file. If a later release changes the on-disk schema, check compatibility before redeploying this revision.

## 2026-12-06 · HTML cache writer contention · `3f619b6`

On a cold HTML request, the reader can skip acquiring a cache lease when its write has waited 250 ms in the local queue or SQLite reports a busy writer. The reader then renders the page directly and records `busy-bypass`. This was the first of the two writer-contention fixes.

## 2026-12-06 · Continuous Mushaf scrolling · `0450e75`

The Mushaf reader checks whether to load the next sheet after scrolling, resizing, or appending content. This fixes a stall when a short sheet leaves the end of the list visible after it loads.

## 2026-12-06 · Quran API routing · `75156cc`

Reader pages under `/quran` now use `/quran/api/v1` for versioned API requests. This keeps tafsir navigation and reader requests on the Quran origin under the two-domain redirect configuration. The release also updated Quran search routing and the service worker.

## 2026-12-06 · Hadith reader cache keys · `a84e691`

Ordinary Hadith reader pages use a separate cache-key revision from canonical table-of-contents pages. Changing the canonical reading order can now preserve warm API responses for ordinary reader pages.
