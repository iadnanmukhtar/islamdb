# IslamDB Phase 2

## Run the API

Use Node 22.12 or newer, the sibling HadithDB checkout with its npm dependencies installed, and the existing MySQL settings. From the IslamDB directory run `npm ci`, `npm run build`, then `npm start`. The default HTTP listener is 127.0.0.1:3005. `HADITHDB_ROOT` can identify an alternate source checkout. `ISLAMDB_SETTINGS` overrides the default settings path of the repository root’s `settings.json`. `ISLAMDB_MYSQL_URL` overrides the connection.

The public reader queries MySQL directly. The notebook, memorization and Community JSON handlers reuse domain logic from the sibling application in the IslamDB process. They share the IslamDB MySQL pool and legacy sign-in, permissions, version checks and data formats. These shared modules retain their existing lazy schema setup and write behavior. Use a test schema for signed-in write tests. Community publication callbacks update Meilisearch. IslamDB's public reader and search handlers do not use the legacy HTML cache.

## Configure search

Set `meilisearch.host` in the private `settings.json` to the endpoint reachable by the API. Supply a search key for queries and a scoped write key for Community publication and index maintenance. The corresponding environment overrides are `MEILI_HOST`, `MEILI_SEARCH_KEY`, and `MEILI_WRITE_KEY`. Keep the administrative master key with the search service.

## Index the corpus

Run `npm run sync:search` against the central instance for the initial backfill or a full refresh. MySQL remains authoritative. The script reads ordered primary-key batches, limits each bulk request by bytes, waits for indexing tasks, then swaps the completed generation into `islamdb_v1`. Rebuilds remove records deleted or withdrawn since the previous generation. A MySQL advisory lock prevents overlapping rebuilds of the same target. A second lock serializes the final article pass and swap against IslamDB's publication callbacks. Classical editorial changes made in HadithDB require a subsequent refresh. Changes written by other applications do not invoke IslamDB's publication callbacks.

Optional `ISLAMDB_BATCH_SIZE` accepts 1–1000. The optional `--sample` flag builds a separate sample index on the configured instance. An interrupted rebuild before the swap leaves the prior live generation serving requests. Inspect Meilisearch tasks before removing an abandoned build index.

## Reader and search contracts

- `GET /api/v1/pages/books?limit=25` lists the catalog. Collection responses carry items and nextOffset, or a named nested page for heading lists. Limit defaults to 25 and is capped at 100.
- `/api/v1/pages/bukhari:1` resolves both primary and virtual references and includes SQL grade, narrator and Sharh data.
- `/api/v1/pages/quran:2:255`, `/api/v1/pages/quran/2/1` and `/api/v1/pages/quran/page/1` resolve an ayah, a Study section and a Mushaf page. Scoped tafsir and translation passages use their book path and ayah bounds.
- `/api/v1/pages/sharh/{alias}` lists the covered books and their paginated headings. Use the book query parameter to select the parent collection. Hadith and heading commentary have separate resource URLs.
- `/api/v1/search?q=…` supports corpus, book and category filters. Results include canonical reader URLs and escaped, marked snippets. Arabic matching uses normalized text, with Quran roots, stems and lemmas from the word corpus. Public article hits are checked against the current MySQL publication before their contents are returned.
- Classical JSON carries a content-derived ETag and the public cache lifetime from the spec. Study, search, Community and error responses bypass shared caches.
- `GET /api/v1/health` reports that the HTTP process is running. It does not probe MySQL or Meilisearch. Verify those through a reader request and a search query respectively.

The public HTML routes, client-side navigation, offline cache and final legacy URL parity checks belong to the later phases.
