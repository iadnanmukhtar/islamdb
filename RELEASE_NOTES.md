# Reader release notes

## Unreleased · Logging setting names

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
