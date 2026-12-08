# Reader release notes

## Unreleased

### Hadith detail pages load similar reports on demand

The bilingual Similar Hadiths heading now opens on selection. The initial web page skips the related-report query, card metadata and passage formatting. Opening the section retrieves the cards, and reopening it reuses the result. Empty results and failed requests have distinct messages, with a retry action after failure. Existing API clients can still request the complete report.

Structured Meilisearch documents now hold the primary detail and related cards separately, including their reader metadata, formatted passages and navigation. Indexed data is scoped to the reader’s cache store. Missing, expired and invalidated documents fall back to the database. The API populates requested documents in the background, with one indexing write in flight per process. Editor fresh reads bypass the index. Operators can prebuild selected references with `npm run index:hadith-reader -- ahmad:14484`, one collection with `--book ALIAS`, or the corpus with `--all`. Run the command with the API’s settings and state directory. Rerunning skips valid documents.

Verified that the initial response plus on-demand cards matched the full response on physical, virtual and numbered-variant references. With the existing grade index populated, Ahmad 14484 went from 15 MySQL calls to zero for the initial detail and seven to zero for its 13 cards. The complete API response also used zero MySQL calls on a reader disk-cache miss. Earlier production-data tests of deferring the cards reduced the initial median from 107.1 ms to 29.7 ms. All 51 server and Quran review tests and seven targeted browser tests passed. A separate check edited a dependency in the local cache, verified that only the affected cards had to be rebuilt, and confirmed that the subsequent card request again used zero MySQL queries.

### API installs clear four dependency deprecation warnings

Clean API installs no longer pull in `string-similarity@4`, `whatwg-encoding@3`, `prebuild-install@7`, or `uuid@9`. Hadith matching now computes the same character-pair score locally. The Notebook HTML parser and SQLite driver were updated, and the Google authentication HTTP client uses a compatible UUID release.

Verified with a clean `npm ci`, the server build and production startup import, and all 50 server and Quran review tests. Hadith match results agreed with the previous implementation on 225 sample pairs. Additional checks covered Notebook HTML sanitization and multipart request formatting.

## 2026-12-07 · Stable reader release (`21fac12`, tag `stable-2026-12-07-2`)

### Filtered Community pages return to the SQL feed

Community tag and category pages again load article previews from MySQL. The earlier concurrency limits, duplicate-request sharing and contributor caching still protect the wall during traffic spikes. Existing Meilisearch card data requires no cleanup for this rollback.

Verified that the application code matches revision `1e4efbe`. All 11 targeted Community and search tests, the server build and the reader TypeScript check passed.

### Community tag traffic leaves capacity for other pages

The reader admits up to four simultaneous tag- or category-filtered Community wall renders per process. Excess requests receive an immediate 503 with a five-second retry hint. At the API, equivalent anonymous filters share an in-progress feed read, and up to four distinct anonymous filtered wall reads run at once. The anonymous contributor ranking refreshes every 15 seconds on demand. Signed-in contributor and feed reads retain their own account state. Crawler rules now discourage traversal of wall tag combinations.

Filtered activity queries check the article and its visibility directly. Public feed reads omit the private draft columns. MySQL reported two query blocks for a tag lookup, down from 19. Compared 20 indexed pages across Everyone, Following and Mine, including multiple tags, category filters and cursors. The populated sample feed and contributor list matched their previous JSON responses.

Verified with 24 simultaneous distinct filtered URLs against an isolated reader and delayed API fixture. Four pages rendered and 20 received retry responses before requesting feed or contributor data. An unfiltered wall loaded during the burst, and filtered requests resumed afterward. Checked duplicate-read sharing, failure recovery, contributor expiry and account isolation. All five Community wall browser tests and both TypeScript checks passed.

## 2026-12-07 · Stable reader release (`e8ed30e`, tag `stable-2026-12-07`)

### Following a member subscribes to their new posts

New follows enable email updates for the author’s published notes and articles. Readers can turn off emails for one author or all followed authors in Email preferences and still follow their activity. Existing subscription choices are preserved when Follow is retried.

Verified new subscriptions, opt-outs, retries and resubscription using a temporary MySQL table. All eight Community wall and Email preferences browser tests passed, along with the server and reader TypeScript checks.

### Shared Community member profiles use the My Profile layout

Opening a member’s Community link shows their avatar, name, handle, bio, counts and published activity in the same layout as My Profile. Follower and activity counts appear on their own line even when the bio is empty. Signed-in visitors see the same Follow or Unfollow button as the contributor list, at the right of the profile on desktop and below the details on phones. Signed-out readers see a sign-in prompt, and private profiles retain their visibility settings.

Verified in Chrome at 390px and 1440px using the reported URL and fixture accounts. Checked profiles with and without a bio, the position of the counts below the handle, member-scoped activity, button styling and placement, follow and unfollow actions, updated follower count, signed-out prompt and unavailable-profile state. The existing My Profile editing and publishing tests and reader TypeScript check passed.

### Bound the wait for a cold HTML cache claim

When the local cache writer already has 32 operations running or waiting, the reader returns HTTP 503 for additional distinct cold HTML claims with `Retry-After: 5`, `Cache-Control: no-store`, and `X-Reader-HTML-Cache: busy`. Warm pages remain available. Requests for an already queued page wait for its claim and recheck ownership and edits before sharing the result. API writes and publication continue through the existing queue.

Verified with real SQLite contention and a local Nginx comparison against the previous build. Each run sent 360 requests at 60 requests per second with a three-second writer stall, a two-second client deadline, and a fixture API. Successful-response p95 fell from 1,779 ms to 77 ms and Nginx 499s fell from 65 to 38. The new reader returned 101 prompt 503s, reducing successful responses from 295 to 221 in that burst. All 60 warm requests succeeded in each run. A regression test covers same-page requests at capacity and recovery after the queue drains.

### AdSense preview on the Hadith homepage

The reader includes the asynchronous AdSense publisher script in its initial HTML. The existing below-content unit still requests an ad only when it approaches the viewport. The homepage also starts with default reader preferences when an embedded browser denies access to local and session storage.

Verified the initial HTML and tested the local homepage in cross-origin Chrome frames at mobile and desktop widths, including a mobile run with both storage APIs blocked. With a stub publisher script, each frame loaded the script once, rendered the library and queued one ad request after scrolling. The reader TypeScript check passed.

### Reuse verified deployment builds

The deployment helper keeps one successful `--check` candidate. A subsequent check or deployment with the same revision, settings file and Node/npm versions uses that build and repeats readiness checks. Running the helper directly still builds and verifies a release when no matching candidate exists.

Verified with an isolated Ubuntu deployment fixture. Two checks and activation used the same release directory and performed one set of installs and builds. Changing the settings or Git revision caused a fresh build.

## 2026-12-07 · Reader release (`f1ab415`)

### Reader-owned domain routing

The reader issues temporary cross-domain redirects for Quran and Hadith pages and preserves query strings and browser fragments. Both domains serve their own `/api/v1/`, `/_build/assets/`, service worker and offline page. Previously issued Quran-prefixed API and build URLs remain available. The accompanying [NGINX patch](docs/nginx-reader-host-routing.patch) removes only the four path-based redirects. Requests for build assets appear in the normal access log of the host that served them.

Verified the patch against a copy of the production sites-enabled file. Production-build browser and HTTP tests cover direct requests and in-app navigation, short book aliases, same-origin API reads and writes, lazy-loaded assets and offline recovery.

### Skip abandoned HTML cache claims

If the proxy disconnects while an HTML request waits for the local cache writer, the reader skips the claim when it reaches the front of the queue. This avoids starting a render and publication for that request. Builds that already own their cache entry can still finish for other readers. With reader cache timing logs enabled, a slow request skipped this way reports `htmlCache: "disconnected"`.

Verified with a held SQLite writer, a disconnected queued request and a subsequent live request for the same page.

### Cross-domain reader navigation and request errors

Opening a Hadith book such as Riyad from the Quran reader switches to the Hadith site and preserves the query and fragment. Quran and Hadith production pages make API requests on the active origin during navigation. If the browser cannot obtain a response for a reader page request, the console records the method, endpoint, page path and browser online status. Query strings are omitted and private sharing tokens are redacted. When a reader page fetch fails and no cached copy is available, the page shows “The reader couldn’t load this page.” Its **Try again** link retries the current address.

Verified the production redirect and the same-origin Quran API response for Riyad. A local Chrome regression test exercised Quran-to-Riyad navigation, checked the resulting book and URL, and forced a page-data failure to verify its console diagnostic, visible retry link, and recovery after the connection returned.

## 2026-12-07 · Reader release (`31ac182`)

### Short book URLs

Root book aliases now return a permanent redirect to the book’s catalog URL. Translations open under `/quran/`, tafsir under `/quran/tafsir/`, and sharh under `/sharh/`. Short Mushaf links select the requested script. Hadith and history collections remain at their root URLs. Redirects carry through passage paths and reader options, including on links using former book aliases.

Verified all 153 distinct aliases in the local catalogs with HTTP HEAD. All 113 scoped books redirected, and all 40 Hadith and history books returned 200 at the root. HTTP GET checks covered passage paths, query parameters and Mushaf script selection. Historical-alias tests and the phone and desktop translation browsing tests passed.

### Sunnah of the Day

Removed the Arabic and English canonical section breadcrumbs from the daily reminder. The excerpts appear together with a compact gap and the linked hadith reference.

Verified the card in Chrome at 390px and 1100px. Both reminder behavior tests passed.

### Quran translation contents

Translation book links now open the standard Quran contents with Juz/Siparas selected and the chosen translation’s book details, downloads and EPUB reader. Surahs, sections, subsections, Juz and Manzil links lead into the study reader for that translation. Short book URLs resolve to the Quran book, and a surah URL opens its first section. The Surahs tab includes authored introductions where available, with links back to the translation and onward to study.

Verified all 22 local translation catalog destinations. Chrome checks at 390 and 1280 pixels covered opening book details, following division and subsection links, returning to contents, and opening the first section from a surah breadcrumb. Also checked Yusuf Ali’s preface, an unknown book, an out-of-range surah, a missing introduction, and preservation of the query string on a surah redirect.

### Quran API paths

Pages with paths beginning with `/quran`, including colon-form ayah links, now use `/quran/api/v1` for reader data, account actions, media and book downloads. Other pages continue to use `/api/v1`. Both prefixes use the same reader proxy and same-origin write checks.

Verified local Chrome network traffic on the Quran home, an ayah, the Mushaf and the Hadith home. A signed-in Playwright fixture also verified that reading and posting a reflection stayed under `/quran/api/v1`. Direct HTTP checks covered both prefixes, all six supported methods, missing endpoints and cross-origin write rejection.

## 2026-12-07 · Logging setting names (`31900fe`)

The four boolean settings under `logging` now use `emit` followed by the records they control. Rename `memory` to `emitRuntimeMemory`, `cacheMisses` to `emitCacheMisses`, `readerCacheTimings` to `emitReaderCacheTimings`, and `mcpRequests` to `emitMcpRequests`. Use `emitSlowQuery` to control slow-query warnings. Set it to `false` to disable them or a nonnegative millisecond threshold (default `3000`, with `0` logging every instrumented query). Both previous threshold names, `slowQueryMs` and `slowQueryThresholdMs`, are supported. Existing settings files continue to work. When both names appear, the new name takes precedence.

## 2026-12-07 · Serve HTML during cache publication

Anonymous cacheable HTML can return as soon as rendering finishes. Concurrent readers can share that render while the existing edit-fenced cache publication runs. Each process can detach up to 32 pages and 16 MiB of HTML at once. When either budget is exhausted the owner waits for publication.

Set `logging.readerCacheTimings` in `settings.json` and restart the reader to enable or disable `slow_reader_request`, `reader_cache_complete`, and `reader_cache_publish_complete`. It defaults to true. Response completion measures the reader handler through HTML handoff. Background publication that finishes five seconds or more after request start logs its own completion with the same request ID.

## 2026-12-07 · Reader cache writer queue

Slow reader records include `writer.claim` and `writer.publish` when the request reaches those operations. Each reports the number of local writes ahead at enqueue (`ahead`), queue wait (`waitMs`), and elapsed time occupying the writer (`runMs`, including SQLite lock retries). `blockedByMs` breaks the wait down by the preceding operations that occupied this process’s writer, including claims, publication, and eviction (`trim`). The five-second warning includes work still in progress. For repeated claims, the writer details describe the latest attempt. The existing phase totals still cover every attempt.

## 2026-12-07 · HTML cache wait timings

For eligible HTML reads, the five-second reader warning reports the active cache phase and cumulative milliseconds by phase. Match its `requestId` to `reader_cache_complete` to see where the remaining time went. `writerQueue` measures time before the local writer starts the claim. `sqliteClaim` includes statement execution and SQLite busy retries. `otherBuilder` measures lease polling delays, while `sharedBuild` measures waiting for a build in this process.

`connectedAtBuild` records whether the reader’s HTTP connection was still open when rendering began. A null value means this request had not started a render at the time of the log. Builds starting after disconnect also emit the completion record if they finish inside five seconds.

## 2026-12-07 · Snappy production snapshot

The `snappy` tag marks commit `b336672`, verified on both the production API and reader. This release restores the December 6 afternoon code from `734063a`, including canonical Hadith browsing, and retains the consolidated production settings layout. MySQL pool options live under `mysql` and connection details under `mysql.connection`. Search batch size and timeout live under `search` and engine credentials under `search.meilisearch`.

### Live browsing observations

In Chrome, the heading appeared in 0.26 seconds on Mushaf page 2 and in 0.65 seconds on Mokhtasar tafsir at 33:11. Selecting **Next page** on the Mushaf brought up the page 3 heading in 0.88 seconds.

The canonical Hadith index heading appeared in 4.3 seconds and section 1.1 in 8.2 seconds. Once the section rendered, its bilingual **Headings** menu opened in 80 milliseconds with the current section highlighted.

Bukhari remained intermittent. Section 1.1 showed its heading in 0.46 seconds on one desktop visit and timed out on another. The contents page returned HTTP 503 after about a minute, and a phone-sized Chrome visit to section 1.1 showed the temporary-unavailability screen. These timings describe individual visits.
