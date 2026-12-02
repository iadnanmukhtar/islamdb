# IslamDB deployment plan for ubuntu-server02

**Status — planning only, December 1, 2026.** The repository and host inspection was read-only. Deployment, public cutover, and a reboot test are future work.

## Host baseline

| Item | Observed state |
| --- | --- |
| Root filesystem | 94% used, 14 GiB available |
| Block volume | `/mnt/volume_nyc1_1795805848623`, ext4, 173 GiB available, boot mount enabled |
| Meilisearch | Healthy on `127.0.0.1:7700`. Its enabled systemd user service owns `islamdb-meili/data.ms` on the volume. |
| PM2 | Running as `adnanmukhtar`. The user unit `pm2.service` is enabled and user lingering is on. The system units `pm2-adnanmukhtar` and `pm2-root` are disabled. |
| Network | nginx is enabled. Port `3005`, the API default, is occupied. Proposed loopback ports `3305` and `3307` were free at inspection. |
| Source | IslamDB tracks `origin/main`. The development checkout contains uncommitted and untracked application changes. The server's existing HadithDB checkout also has local changes. |

## 1. Select the release

Review, commit, and push the intended IslamDB changes before the first server clone. Record the tested HadithDB commit with the IslamDB release. The API imports sibling HadithDB modules at runtime, and the client installs `../../hadithdb/packages/quran-review-core` at build time. Give IslamDB a separate HadithDB checkout pinned to that commit.

## 2. Place code and runtime files on block storage

Create the following layout under `/mnt/volume_nyc1_1795805848623/islamdb/`, alongside the existing `islamdb-meili/` directory. Check the mount before creating directories.

| Directory | Purpose |
| --- | --- |
| `src/islamdb/` | Deployment account's Git clone of IslamDB tracking `origin/main` |
| `src/hadithdb/` | Pinned sibling source for preparing a release |
| `releases/<release-id>/` | Versioned builds with adjacent `islamdb/` and `hadithdb/` directories and their runtime dependencies |
| `current` | Symlink to the active release |
| `home/` | Service home, including `.hadithdb/settings.json`, `.hadithdb/cache/`, and `.config/islamdb/search.json` |
| `cache/`, `tmp/` | npm and build caches, temporary files |
| `pm2/`, `logs/` | PM2 state and saved process list, application logs, and IslamDB virtual-host logs |

Set `HOME`, `PM2_HOME`, `XDG_CACHE_HOME`, `npm_config_cache`, and `TMPDIR` to the corresponding volume paths for the processes that use them. The service home matters because shared HadithDB modules derive paths from the home directory. Set `ISLAMDB_SETTINGS` to the service settings file, keep credentials outside Git with mode `0600`, and restrict access to the PM2 directory. Give nginx access to its own log directory. Configure log rotation and retention, and monitor volume usage across releases, logs, and the search index. Browser offline caches remain on readers' devices.

## 3. Build the API and reader

Use a tested Node.js version satisfying the repository minimum of 22.12. Stage both selected revisions under the candidate release and install the sibling HadithDB dependencies. From the staged IslamDB directory, run:

```sh
npm ci
npm --prefix client ci
npm run build
npm --prefix client run build
```

Use a version-controlled PM2 ecosystem file with one instance of each process. Set the working directory to the active IslamDB release and provide the production environment explicitly.

| PM2 process | Entry point | Proposed binding | Process settings |
| --- | --- | --- | --- |
| `islamdb-api` | `dist/server/main.js` | `HOST=127.0.0.1 PORT=3305` | Set `HADITHDB_ROOT` to the release's sibling checkout. Connect to the existing MySQL corpus and local Meilisearch instance. |
| `islamdb-reader` | `client/.output/server/index.mjs` | `HOST=127.0.0.1 PORT=3307` | Set `ISLAMDB_API_ORIGIN=http://127.0.0.1:3305`. |

Reuse the existing Meilisearch service and verify a known search against `islamdb_v1`. Configure the API's search key and the scoped write key needed for Community publication. See [API and search configuration](PHASE-2.md).

## 4. Restore both processes on reboot

Create a dedicated system-level systemd unit for the IslamDB PM2 instance, running as an unprivileged account. Set `RequiresMountsFor=/mnt/volume_nyc1_1795805848623` and verify the mount point in an `ExecStartPre` check. Supply explicit Node and PM2 paths and the volume-backed service environment. An unavailable volume should stop startup before PM2 creates state on the root disk.

Start the two processes under the dedicated `PM2_HOME`, save their list with `pm2 save`, and configure the unit to restore it with `pm2 resurrect`. Use that same account and PM2 home for status, logs, restarts, and future saves. Enable the dedicated unit at deployment. HadithDB and Meilisearch keep their existing supervisors. See [PM2 startup](https://pm2.keymetrics.io/docs/usage/startup/) and [systemd mount dependencies](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html#RequiresMountsFor=).

## 5. Update from Git and roll back

Configure read access to the remote for the deployment account, set the clone's upstream to `origin/main`, and set `git config pull.ff only` in the IslamDB clone. A routine update begins with:

```sh
cd /mnt/volume_nyc1_1795805848623/islamdb/src/islamdb
git pull
```

The deployment script to be implemented should stage the pulled commit and its matching HadithDB revision in a fresh release directory. Build there and smoke-test the candidate on spare loopback ports while the current release serves traffic. On success, switch `current` atomically, restart both PM2 processes against it, and repeat the checks. If activation fails, switch back to the previous release, restart both processes, and verify recovery. Retain the previous release and its dependencies until the new release passes verification. A Git pull updates the source checkout independently of activation.

## 6. Verify and cut over

1. Recheck the mount, available disk space, and port availability immediately before deploying.
2. Check `/api/v1/health` on the API, retrieve a known MySQL-backed passage such as `/api/v1/pages/bukhari:1`, and query `/api/v1/search?q=mercy` for a known result. The health endpoint alone only checks the HTTP process.
3. Request `/quran:2:255` through the reader, inspect the rendered passage, and verify the reader's API proxy. Confirm new cache, temporary, and log files resolve to the block volume.
4. Test restoration through the dedicated systemd unit. During an agreed maintenance window, reboot and repeat the checks before an interactive login. Verify Meilisearch and both PM2 processes recovered.
5. Once the public hostname is chosen, configure its nginx TLS virtual host to forward requests to the reader on `127.0.0.1:3307`. Verify the public reader, search, proxy routes, and Google sign-in for that origin.

## Publication discovery

The reader serves `/feed.atom` and advertises it in the HTML head. It contains the 100 most recently published or publicly updated Community and Blog articles. The existing `/sitemap.xml` covers the archive.

1. Set `ISLAMDB_PUBLIC_ORIGIN` on the API service to the reader's public HTTPS origin. Set `ISLAMDB_WEBSUB_HUB` to the publisher endpoint, for example `https://pubsubhubbub.appspot.com/`. The API enables notifications when both variables are present. The service account needs a writable, persistent `ISLAMDB_STATE_DIR` (default `~/.islamdb`) for its delivery checkpoint.
2. After deployment, fetch `/feed.atom` anonymously on the public reader. Check that its self link and article links use the public domain and its hub link points to the configured endpoint. Allow public requests to this route through the CDN and avoid serving stale cached copies.
3. Verify the production domain in Google Search Console using its DNS verification record. In **Sitemaps**, submit the public URLs for `/sitemap.xml` and `/feed.atom` once. Subsequent publications update the feed automatically.
4. After a publication, open its canonical URL in **URL Inspection** to check indexing status and the last crawl. Compare the publication timestamp with the first verified Googlebot request in the production access logs to measure discovery latency. The API logs failed hub notifications and retries with backoff. A successful delivery records a feed fingerprint in the state directory.

Google controls when it crawls and indexes a URL. [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) and [URL Inspection guidance](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl).
