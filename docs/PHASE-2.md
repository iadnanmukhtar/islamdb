# IslamDB Phase 2

## Run the API

Use Node 22.12 or newer, the sibling HadithDB checkout with its npm dependencies installed, and the existing MySQL settings. From the IslamDB directory run `npm ci`, `npm run build`, then `npm start`. The default HTTP listener is 127.0.0.1:3005. `HADITHDB_ROOT` can identify an alternate source checkout. `ISLAMDB_SETTINGS` overrides the default settings path of ~/.hadithdb/settings.json. `ISLAMDB_MYSQL_URL` overrides the connection. Keep settings outside the project.

The public reader queries MySQL directly. The notebook, memorization and Community JSON handlers reuse domain logic from the sibling application in the IslamDB process. They share the IslamDB MySQL pool and legacy sign-in, permissions, version checks and data formats. These shared modules retain their existing lazy schema setup and write behavior. Use a test schema for signed-in write tests. Community publication callbacks update Meilisearch. IslamDB's public reader and search handlers do not use the legacy HTML cache.

## One central search server

Install on the Ubuntu server as the usual Homebrew user:

```sh
brew install meilisearch
meilisearch --version
```

Run the service in production mode with a private master key, persistent storage and a loopback listener. Nginx on the application host can proxy /api/v1/ to the IslamDB Express process. Only the backend needs search access. From the Mac, an SSH forward can connect to the central engine:

```sh
ssh -fNT -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -i ~/.ssh/new_server_key -L 127.0.0.1:17700:127.0.0.1:7700 adnanmukhtar@ubuntu-server02
```

Set `MEILI_HOST` to http://127.0.0.1:17700 on the Mac, and to http://127.0.0.1:7700 for an API process on the search server. A separate application host needs a private network connection or tunnel. There is no default search host. Provide a search-only key in `MEILI_SEARCH_KEY` and an index-management key in `MEILI_WRITE_KEY` to the processes that need them. The API uses the writer during Community publication. The settings-file equivalents are `meilisearch.host`, `meilisearch.searchKey` and `meilisearch.writeKey`. The master key belongs to service administration.

The configured Ubuntu user service is `islamdb-meilisearch.service`. Check it with `systemctl --user status islamdb-meilisearch`. User lingering is enabled for startup after reboot. The live database is `/mnt/volume_nyc1_1795805848623/islamdb-meili/data.ms` on the dedicated ext4 volume. Its system mount unit is enabled at boot. Meilisearch checks that the volume is mounted before opening the database. The initial import runs on Ubuntu from `~/.local/share/islamdb/indexer` using `HADITHDB_ROOT=~/hadithdb`. Check its log with `journalctl --user -u islamdb-initial-import`. Both hosts load their own mode-0600 `~/.config/islamdb/search.json` with fields `host`, `searchKey` and `writeKey`; environment variables take precedence. The Mac forward lasts for the SSH session and can be reestablished using the command above. The server's deployed web frontend does not require a Meilisearch route.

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
