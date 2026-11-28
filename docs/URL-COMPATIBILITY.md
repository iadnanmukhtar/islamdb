# URL compatibility matrix

Proposed Phase 2 and 3 contracts, audited at HadithDB commit `f2ba6134f0272de60d35c9e1f05be38a8da560cf`. Each row cites the registration in the sibling checkout. Patterns are Express patterns, including literal colons in compound references. All inbound paths stay at the displayed URL. “SolidStart, same URL” denotes SSR on first load and client navigation thereafter. The proposed pages resource returns typed page data with bounded lists and continuation links. Pass through the applicable query parameters. HTTP handlers retain their original status, format, method and access checks.

Rows follow application mount order. USE matches a prefix. ALL matches every method. GET also handles HEAD unless overridden. Some registrations fall through to a later handler. The two global wildcard rows are host canonicalizers. The static mounts serve the corresponding files under public/static and public. See [audit notes](PHASE-1.md) for conditional paths and the Quran API rewrite.

| Method | Legacy URL / mount | IslamDB owner | Proposed data endpoint or behavior | Legacy source |
|---|---|---|---|---|
| GET | `/.well-known/openai-apps-challenge` | HTTP handler | Preserve status, headers and representation | `app.js:397` |
| GET | `/quran-library/editions/:book` | HTTP handler | Preserve protocol, redirect, or status | `lib/QuranPublication.js:132` |
| GET | `/quran-library/files/:hash([0-9a-f]{64})` | HTTP handler | Preserve protocol, redirect, or status | `lib/QuranPublication.js:140` |
| USE | `/static` | HTTP handler | Preserve status, headers and representation | `app.js:403` |
| GET | `/.well-known/webfinger` | HTTP handler | Preserve protocol, redirect, or status | `routes/activitypub.js:15` |
| GET | `/activitypub/actors/:id` | HTTP handler | Preserve protocol, redirect, or status | `routes/activitypub.js:16` |
| GET | `/activitypub/actors/:id/outbox` | HTTP handler | Preserve protocol, redirect, or status | `routes/activitypub.js:17` |
| GET | `/activitypub/actors/:id/followers` | HTTP handler | Preserve protocol, redirect, or status | `routes/activitypub.js:18` |
| GET | `/activitypub/objects/:source/:id/:token` | HTTP handler | Preserve protocol, redirect, or status | `routes/activitypub.js:23` |
| GET | `/activitypub/activities/:id` | HTTP handler | Preserve protocol, redirect, or status | `routes/activitypub.js:24` |
| POST | `/activitypub/actors/:id/inbox` | HTTP handler | Preserve protocol, redirect, or status | `routes/activitypub.js:25` |
| ALL | `/activitypub/*` | HTTP handler | Preserve protocol, redirect, or status | `routes/activitypub.js:34` |
| GET | `/manifests/:app.webmanifest` | HTTP handler | Preserve status, headers and representation | `app.js:439` |
| GET | `/robots.txt` | HTTP handler | Preserve status, headers and representation | `app.js:471` |
| USE | `/` | HTTP handler | Preserve status, headers and representation | `app.js:481` |
| GET | `/terms` | SolidStart, same URL | Static page copy | `app.js:482` |
| GET | `/html/terms.html` | SolidStart, same URL | Static page copy | `app.js:482` |
| GET | `/html/privacy.html` | SolidStart, same URL | Static page copy | `app.js:482` |
| POST | `/admin/session` | Private HTTP adapter | `/api/v1/admin/session` | `routes/admin.js:8` |
| GET | `/admin/downloads/:bookAlias.:format(json\|epub)` | HTTP handler | Preserve protocol, redirect, or status | `routes/admin.js:10` |
| GET | `/admin/downloads/quran/:translationAlias.:format(json\|epub)` | HTTP handler | Preserve protocol, redirect, or status | `routes/admin.js:11` |
| GET | `/admin/downloads/quran/tafsir/:tafsirAlias.:format(json\|epub)` | HTTP handler | Preserve protocol, redirect, or status | `routes/admin.js:12` |
| GET | `/admin/downloads/sharh/:alias.:format(json\|epub)` | HTTP handler | Preserve protocol, redirect, or status | `routes/admin.js:13` |
| GET | `/admin/book-aliases` | Private HTTP adapter | `/api/v1/admin/book-aliases` | `routes/admin.js:14` |
| GET | `/admin/legacy-graders` | Private HTTP adapter | `/api/v1/admin/legacy-graders` | `routes/admin.js:17` |
| GET | `/admin` | SolidStart, same URL | `/api/v1/pages/admin` | `routes/admin.js:20` |
| GET | `/about` | SolidStart, same URL | Static page copy | `app.js:499` |
| GET | `/vendor/marked/marked.min.js` | HTTP handler | Preserve status, headers and representation | `app.js:505` |
| GET | `/vendor/toastr/toastr.min.js` | HTTP handler | Preserve status, headers and representation | `app.js:508` |
| GET | `/vendor/toastr/toastr.min.css` | HTTP handler | Preserve status, headers and representation | `app.js:511` |
| GET | `/shared/quran-review-core.js` | HTTP handler | Preserve status, headers and representation | `app.js:514` |
| ALL | `/*` | HTTP handler | Preserve status, headers and representation | `app.js:527` |
| ALL | `/*` | HTTP handler | Preserve status, headers and representation | `app.js:535` |
| USE | `/recent` | HTTP handler | Preserve status, headers and representation | `app.js:580` |
| USE | `/highlights` | HTTP handler | Preserve status, headers and representation | `app.js:581` |
| USE | `/commented` | HTTP handler | Preserve status, headers and representation | `app.js:582` |
| USE | `/titled` | HTTP handler | Preserve status, headers and representation | `app.js:583` |
| ALL | `/requests` | HTTP handler | Preserve status, headers and representation | `app.js:585` |
| ALL | `/requests/feed` | HTTP handler | Preserve status, headers and representation | `app.js:585` |
| ALL | `/requests/rss` | HTTP handler | Preserve status, headers and representation | `app.js:585` |
| GET | `/books` | SolidStart, same URL | `/api/v1/pages/books` | `routes/books.js:65` |
| GET | `/books/quran-navigation` | HTTP adapter | `/api/v1/reader/quran/navigation` | `routes/books.js:67` |
| GET | `/books/tafsir` | HTTP redirect | Resolve legacy Location, query and status | `routes/books.js:143` |
| GET | `/sharh` | SolidStart, same URL | `/api/v1/pages/sharh` | `routes/sharh.js:20` |
| GET | `/sharh/:alias.:format(json\|epub)` | HTTP handler | Preserve protocol, redirect, or status | `routes/sharh.js:61` |
| GET | `/sharh/:alias/heading/:id` | SolidStart, same URL | `/api/v1/pages/sharh/:alias/heading/:id` | `routes/sharh.js:62` |
| GET | `/sharh/:alias/:reference` | SolidStart, same URL | `/api/v1/pages/sharh/:alias/:reference` | `routes/sharh.js:63` |
| GET | `/sharh/:alias` | SolidStart, same URL | `/api/v1/pages/sharh/:alias` | `routes/sharh.js:64` |
| ALL | `/tag/:tag` | HTTP handler | Preserve protocol, redirect, or status | `routes/tag.js:9` |
| ALL | `/quran/tag/:tag` | HTTP handler | Preserve protocol, redirect, or status | `routes/tag.js:9` |
| GET | `/api/update/book-toc/:bookId` | Express adapter | `/api/v1/update/book-toc/:bookId` | `routes/update.js:70` |
| POST | `/api/update/book-toc/:bookId` | Express adapter | `/api/v1/update/book-toc/:bookId` | `routes/update.js:75` |
| POST | `/api/update/:id/:prop` | Express adapter | `/api/v1/update/:id/:prop` | `routes/update.js:110` |
| GET | `/quran/api/update/book-toc/:bookId` | Express adapter | `/api/v1/update/book-toc/:bookId` | `routes/update.js:70` |
| POST | `/quran/api/update/book-toc/:bookId` | Express adapter | `/api/v1/update/book-toc/:bookId` | `routes/update.js:75` |
| POST | `/quran/api/update/:id/:prop` | Express adapter | `/api/v1/update/:id/:prop` | `routes/update.js:110` |
| POST | `/api/client-errors` | Express adapter | `/api/v1/client-errors` | `routes/clientErrors.js:38` |
| POST | `/quran/api/client-errors` | Express adapter | `/api/v1/client-errors` | `routes/clientErrors.js:38` |
| GET | `/mcp-server/schema.json` | HTTP handler | Serve JSON schema | `routes/mcpMarketing.js:9` |
| GET | `/mcp-server` | SolidStart, same URL | `/api/v1/pages/mcp-server` | `routes/mcpMarketing.js:19` |
| OPTIONS | `/mcp` | HTTP handler | Preserve protocol, redirect, or status | `routes/mcp.js:164` |
| GET | `/mcp` | HTTP handler | Preserve protocol, redirect, or status | `routes/mcp.js:168` |
| DELETE | `/mcp` | HTTP handler | Preserve protocol, redirect, or status | `routes/mcp.js:169` |
| PUT | `/mcp` | HTTP handler | Preserve protocol, redirect, or status | `routes/mcp.js:170` |
| PATCH | `/mcp` | HTTP handler | Preserve protocol, redirect, or status | `routes/mcp.js:171` |
| POST | `/mcp` | HTTP handler | Preserve protocol, redirect, or status | `routes/mcp.js:173` |
| GET | `/api/chatkit/config` | Express adapter | `/api/v1/chatkit/config` | `routes/chatkit.js:11` |
| POST | `/api/chatkit` | Express adapter | `/api/v1/chatkit` | `routes/chatkit.js:15` |
| GET | `/quran/api/chatkit/config` | Express adapter | `/api/v1/chatkit/config` | `routes/chatkit.js:11` |
| POST | `/quran/api/chatkit` | Express adapter | `/api/v1/chatkit` | `routes/chatkit.js:15` |
| GET | `/settings` | SolidStart, same URL | `/api/v1/pages/settings` | `routes/settings.js:8` |
| GET | `/quran/settings` | SolidStart, same URL | `/api/v1/pages/quran/settings` | `routes/settings.js:8` |
| GET | `/login/:userId` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:151` |
| GET | `/quran/login/:userId` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:151` |
| GET | `/api/login/logout` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:83` |
| GET | `/api/login/session` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:99` |
| POST | `/api/login/google` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:126` |
| GET | `/api/login/:userId` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:151` |
| GET | `/quran/api/login/logout` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:83` |
| GET | `/quran/api/login/session` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:99` |
| POST | `/quran/api/login/google` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:126` |
| GET | `/quran/api/login/:userId` | HTTP handler | Preserve protocol, redirect, or status | `routes/login.js:151` |
| GET | `/blog` | SolidStart, same URL | `/api/v1/pages/blog` | `routes/blog.js:13` |
| GET | `/blog/feed` | HTTP handler | Preserve protocol, redirect, or status | `routes/blog.js:58` |
| GET | `/blog/rss` | HTTP handler | Preserve protocol, redirect, or status | `routes/blog.js:70` |
| GET | `/blog/Attachments/*` | HTTP handler | Preserve protocol, redirect, or status | `routes/blog.js:83` |
| GET | `/blog/:title` | SolidStart, same URL | `/api/v1/pages/blog/:title` | `routes/blog.js:91` |
| USE | `/tafsir` | HTTP handler | Preserve status, headers and representation | `app.js:613` |
| USE | `/quran/tafsirs` | HTTP handler | Preserve status, headers and representation | `app.js:616` |
| GET | `/quran/tafsir/:tafsirAlias.:format(json\|epub)` | HTTP handler | Preserve protocol, redirect, or status | `routes/tafsirs.js:10` |
| GET | `/quran/tafsir` | SolidStart, same URL | `/api/v1/pages/quran/tafsir` | `routes/tafsirs.js:12` |
| GET | `/quran/tafsir/:tafsir/juz/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/tafsir.js:56` |
| GET | `/quran/tafsir/:tafsir/manzil/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/tafsir.js:80` |
| GET | `/quran/tafsir/:tafsir` | SolidStart, same URL | `/api/v1/pages/quran/tafsir/:tafsir` | `routes/tafsir.js:99` |
| GET | `/quran/tafsir/:tafsir/introduction` | SolidStart, same URL | `/api/v1/pages/quran/tafsir/:tafsir/introduction` | `routes/tafsir.js:110` |
| GET | `/quran/tafsir/:tafsir/quran::surah::start-:end` | SolidStart, same URL | `/api/v1/pages/quran/tafsir/:tafsir/quran::surah::start-:end` | `routes/tafsir.js:163` |
| GET | `/quran/tafsir/:tafsir/quran::surah::start` | SolidStart, same URL | `/api/v1/pages/quran/tafsir/:tafsir/quran::surah::start` | `routes/tafsir.js:164` |
| GET | `/quran/tafsir/:tafsir/:surah` | HTTP redirect | Resolve legacy Location, query and status | `routes/tafsir.js:166` |
| GET | `/quran/tafsir/:tafsir/:surah/:section/:subsection` | HTTP redirect | Resolve legacy Location, query and status | `routes/tafsir.js:189` |
| GET | `/quran/tafsir/:tafsir/:surah/:section` | SolidStart, same URL | `/api/v1/pages/quran/tafsir/:tafsir/:surah/:section` | `routes/tafsir.js:209` |
| GET | `/quran/translations` | SolidStart, same URL | `/api/v1/pages/quran/translations` | `routes/translations.js:19` |
| GET | `/quran/translations/:surah/:ayah` | HTTP redirect | Resolve legacy Location, query and status | `routes/translations.js:37` |
| GET | `/quran/translations/:ref` | SolidStart, same URL | `/api/v1/pages/quran/translations/:ref` | `routes/translations.js:53` |
| GET | `/api/proxy/quran-audio/recitations` | Express adapter | `/api/v1/proxy/quran-audio/recitations` | `routes/proxy.js:66` |
| GET | `/api/proxy/quran-audio/passage` | Express adapter | `/api/v1/proxy/quran-audio/passage` | `routes/proxy.js:73` |
| GET | `/api/proxy/tafsir/books` | Express adapter | `/api/v1/proxy/tafsir/books` | `routes/proxy.js:100` |
| GET | `/api/proxy/quran-reader/versions` | Express adapter | `/api/v1/proxy/quran-reader/versions` | `routes/proxy.js:108` |
| GET | `/api/proxy/quran-reader/default/:surah` | Express adapter | `/api/v1/proxy/quran-reader/default/:surah` | `routes/proxy.js:113` |
| GET | `/api/proxy/translations/books` | Express adapter | `/api/v1/proxy/translations/books` | `routes/proxy.js:124` |
| GET | `/api/proxy/translations/local` | Express adapter | `/api/v1/proxy/translations/local` | `routes/proxy.js:132` |
| GET | `/api/proxy/tafsir/local` | Express adapter | `/api/v1/proxy/tafsir/local` | `routes/proxy.js:203` |
| GET | `/api/proxy/tafsir` | Express adapter | `/api/v1/proxy/tafsir` | `routes/proxy.js:258` |
| GET | `/api/proxy/:url` | Express adapter | `/api/v1/proxy/:url` | `routes/proxy.js:295` |
| GET | `/quran/api/proxy/quran-audio/recitations` | Express adapter | `/api/v1/proxy/quran-audio/recitations` | `routes/proxy.js:66` |
| GET | `/quran/api/proxy/quran-audio/passage` | Express adapter | `/api/v1/proxy/quran-audio/passage` | `routes/proxy.js:73` |
| GET | `/quran/api/proxy/tafsir/books` | Express adapter | `/api/v1/proxy/tafsir/books` | `routes/proxy.js:100` |
| GET | `/quran/api/proxy/quran-reader/versions` | Express adapter | `/api/v1/proxy/quran-reader/versions` | `routes/proxy.js:108` |
| GET | `/quran/api/proxy/quran-reader/default/:surah` | Express adapter | `/api/v1/proxy/quran-reader/default/:surah` | `routes/proxy.js:113` |
| GET | `/quran/api/proxy/translations/books` | Express adapter | `/api/v1/proxy/translations/books` | `routes/proxy.js:124` |
| GET | `/quran/api/proxy/translations/local` | Express adapter | `/api/v1/proxy/translations/local` | `routes/proxy.js:132` |
| GET | `/quran/api/proxy/tafsir/local` | Express adapter | `/api/v1/proxy/tafsir/local` | `routes/proxy.js:203` |
| GET | `/quran/api/proxy/tafsir` | Express adapter | `/api/v1/proxy/tafsir` | `routes/proxy.js:258` |
| GET | `/quran/api/proxy/:url` | Express adapter | `/api/v1/proxy/:url` | `routes/proxy.js:295` |
| GET | `/items/:id` | HTTP handler | Preserve status, headers and representation | `app.js:625` |
| GET | `/api/content-items/actions` | Express adapter | `/api/v1/content-items/actions` | `routes/content_items.js:8` |
| GET | `/api/content-items/bookmarks` | Express adapter | `/api/v1/content-items/bookmarks` | `routes/content_items.js:19` |
| DELETE | `/api/content-items/bookmarks` | Express adapter | `/api/v1/content-items/bookmarks` | `routes/content_items.js:20` |
| PUT | `/api/content-items/:id/bookmark` | Express adapter | `/api/v1/content-items/:id/bookmark` | `routes/content_items.js:21` |
| GET | `/quran/api/content-items/actions` | Express adapter | `/api/v1/content-items/actions` | `routes/content_items.js:8` |
| GET | `/quran/api/content-items/bookmarks` | Express adapter | `/api/v1/content-items/bookmarks` | `routes/content_items.js:19` |
| DELETE | `/quran/api/content-items/bookmarks` | Express adapter | `/api/v1/content-items/bookmarks` | `routes/content_items.js:20` |
| PUT | `/quran/api/content-items/:id/bookmark` | Express adapter | `/api/v1/content-items/:id/bookmark` | `routes/content_items.js:21` |
| GET | `/api/comments/counts` | Express adapter | `/api/v1/comments/counts` | `routes/comments.js:103` |
| GET | `/api/comments/:hadithId` | Express adapter | `/api/v1/comments/:hadithId` | `routes/reflections.js:205` |
| POST | `/api/comments/:hadithId` | Express adapter | `/api/v1/comments/:hadithId` | `routes/reflections.js:230` |
| PUT | `/api/comments/:commentId` | Express adapter | `/api/v1/comments/:commentId` | `routes/reflections.js:279` |
| DELETE | `/api/comments/:commentId` | Express adapter | `/api/v1/comments/:commentId` | `routes/reflections.js:313` |
| POST | `/api/comments/:commentId/vote` | Express adapter | `/api/v1/comments/:commentId/vote` | `routes/reflections.js:348` |
| GET | `/quran/api/comments/counts` | Express adapter | `/api/v1/comments/counts` | `routes/comments.js:103` |
| GET | `/quran/api/comments/:hadithId` | Express adapter | `/api/v1/comments/:hadithId` | `routes/reflections.js:205` |
| POST | `/quran/api/comments/:hadithId` | Express adapter | `/api/v1/comments/:hadithId` | `routes/reflections.js:230` |
| PUT | `/quran/api/comments/:commentId` | Express adapter | `/api/v1/comments/:commentId` | `routes/reflections.js:279` |
| DELETE | `/quran/api/comments/:commentId` | Express adapter | `/api/v1/comments/:commentId` | `routes/reflections.js:313` |
| POST | `/quran/api/comments/:commentId/vote` | Express adapter | `/api/v1/comments/:commentId/vote` | `routes/reflections.js:348` |
| GET | `/blog-comments/:slug` | Express adapter | `/api/v1/blog-comments/:slug` | `routes/reflections.js:205` |
| POST | `/blog-comments/:slug` | Express adapter | `/api/v1/blog-comments/:slug` | `routes/reflections.js:230` |
| PUT | `/blog-comments/:commentId` | Express adapter | `/api/v1/blog-comments/:commentId` | `routes/reflections.js:279` |
| DELETE | `/blog-comments/:commentId` | Express adapter | `/api/v1/blog-comments/:commentId` | `routes/reflections.js:313` |
| POST | `/blog-comments/:commentId/vote` | Express adapter | `/api/v1/blog-comments/:commentId/vote` | `routes/reflections.js:348` |
| GET | `/api/blog-comments/:slug` | Express adapter | `/api/v1/blog-comments/:slug` | `routes/reflections.js:205` |
| POST | `/api/blog-comments/:slug` | Express adapter | `/api/v1/blog-comments/:slug` | `routes/reflections.js:230` |
| PUT | `/api/blog-comments/:commentId` | Express adapter | `/api/v1/blog-comments/:commentId` | `routes/reflections.js:279` |
| DELETE | `/api/blog-comments/:commentId` | Express adapter | `/api/v1/blog-comments/:commentId` | `routes/reflections.js:313` |
| POST | `/api/blog-comments/:commentId/vote` | Express adapter | `/api/v1/blog-comments/:commentId/vote` | `routes/reflections.js:348` |
| GET | `/quran/api/blog-comments/:slug` | Express adapter | `/api/v1/blog-comments/:slug` | `routes/reflections.js:205` |
| POST | `/quran/api/blog-comments/:slug` | Express adapter | `/api/v1/blog-comments/:slug` | `routes/reflections.js:230` |
| PUT | `/quran/api/blog-comments/:commentId` | Express adapter | `/api/v1/blog-comments/:commentId` | `routes/reflections.js:279` |
| DELETE | `/quran/api/blog-comments/:commentId` | Express adapter | `/api/v1/blog-comments/:commentId` | `routes/reflections.js:313` |
| POST | `/quran/api/blog-comments/:commentId/vote` | Express adapter | `/api/v1/blog-comments/:commentId/vote` | `routes/reflections.js:348` |
| GET | `/api/likes/:hadithId` | Express adapter | `/api/v1/likes/:hadithId` | `routes/likes.js:179` |
| POST | `/api/likes/:hadithId` | Express adapter | `/api/v1/likes/:hadithId` | `routes/likes.js:232` |
| GET | `/quran/api/likes/:hadithId` | Express adapter | `/api/v1/likes/:hadithId` | `routes/likes.js:179` |
| POST | `/quran/api/likes/:hadithId` | Express adapter | `/api/v1/likes/:hadithId` | `routes/likes.js:232` |
| USE | `/liked` | HTTP handler | Preserve status, headers and representation | `app.js:642` |
| GET | `/bookmarks` | SolidStart, same URL | `/api/v1/pages/bookmarks` | `routes/bookmarks.js:14` |
| GET | `/community/profile-photo/:handle/:hash` | HTTP handler | Preserve protocol, redirect, or status | `routes/community.js:120` |
| GET | `/community/media/:id` | HTTP handler | Preserve protocol, redirect, or status | `routes/community.js:125` |
| GET | `/community/email-preferences` | SolidStart, same URL | `/api/v1/pages/community/email-preferences` | `routes/community.js:135` |
| GET | `/community/email-unsubscribe/:token/:category` | SolidStart, same URL | `/api/v1/pages/community/email-unsubscribe/:token/:category` | `routes/community.js:140` |
| POST | `/community/email-unsubscribe/:token/:category` | SolidStart, same URL | `/api/v1/pages/community/email-unsubscribe/:token/:category` | `routes/community.js:145` |
| GET | `/community/unsubscribe/:token` | SolidStart, same URL | `/api/v1/pages/community/unsubscribe/:token` | `routes/community.js:151` |
| POST | `/community/unsubscribe/:token` | SolidStart, same URL | `/api/v1/pages/community/unsubscribe/:token` | `routes/community.js:155` |
| GET | `/community` | SolidStart, same URL | `/api/v1/pages/community` | `routes/community.js:160` |
| GET | `/community/p/:guid` | SolidStart, same URL | `/api/v1/pages/community/p/:guid` | `routes/community.js:161` |
| GET | `/community/moderation` | SolidStart, same URL | `/api/v1/pages/community/moderation` | `routes/community.js:167` |
| GET | `/community/following` | SolidStart, same URL | `/api/v1/pages/community/following` | `routes/community.js:168` |
| GET | `/community/mine` | SolidStart, same URL | `/api/v1/pages/community/mine` | `routes/community.js:168` |
| GET | `/community/write` | SolidStart, same URL | `/api/v1/pages/community/write` | `routes/community.js:168` |
| GET | `/community/@:handle` | SolidStart, same URL | `/api/v1/pages/community/@:handle` | `routes/community.js:169` |
| GET | `/community/@:handle/:id` | SolidStart, same URL | `/api/v1/pages/community/@:handle/:id` | `routes/community.js:173` |
| GET | `/api/community/me` | Express adapter | `/api/v1/community/me` | `routes/community.js:26` |
| GET | `/api/community/email-preferences` | Express adapter | `/api/v1/community/email-preferences` | `routes/community.js:32` |
| PUT | `/api/community/email-preferences` | Express adapter | `/api/v1/community/email-preferences` | `routes/community.js:33` |
| GET | `/api/community/alerts` | Express adapter | `/api/v1/community/alerts` | `routes/community.js:35` |
| PUT | `/api/community/alerts/read` | Express adapter | `/api/v1/community/alerts/read` | `routes/community.js:36` |
| GET | `/api/community/me/followers` | Express adapter | `/api/v1/community/me/followers` | `routes/community.js:37` |
| GET | `/api/community/profile/handle-availability` | Express adapter | `/api/v1/community/profile/handle-availability` | `routes/community.js:38` |
| PUT | `/api/community/profile` | Express adapter | `/api/v1/community/profile` | `routes/community.js:39` |
| PUT | `/api/community/likes/:source/:id` | Express adapter | `/api/v1/community/likes/:source/:id` | `routes/community.js:40` |
| POST | `/api/community/media` | Express adapter | `/api/v1/community/media` | `routes/community.js:43` |
| GET | `/api/community/source-preview-image` | Express adapter | `/api/v1/community/source-preview-image` | `routes/community.js:45` |
| GET | `/api/community/link-preview-image` | Express adapter | `/api/v1/community/link-preview-image` | `routes/community.js:50` |
| GET | `/api/community/link-preview` | Express adapter | `/api/v1/community/link-preview` | `routes/community.js:55` |
| POST | `/api/community/link-preview` | Express adapter | `/api/v1/community/link-preview` | `routes/community.js:56` |
| PUT | `/api/community/votes/:source/:id` | Express adapter | `/api/v1/community/votes/:source/:id` | `routes/community.js:57` |
| PUT | `/api/community/reposts/:source/:id` | Express adapter | `/api/v1/community/reposts/:source/:id` | `routes/community.js:58` |
| GET | `/api/community/discussion/:source/:id` | Express adapter | `/api/v1/community/discussion/:source/:id` | `routes/community.js:59` |
| POST | `/api/community/discussion/:source/:id` | Express adapter | `/api/v1/community/discussion/:source/:id` | `routes/community.js:60` |
| GET | `/api/community/contributors` | Express adapter | `/api/v1/community/contributors` | `routes/community.js:61` |
| GET | `/api/community/authors` | Express adapter | `/api/v1/community/authors` | `routes/community.js:62` |
| GET | `/api/community/blog-feed-state` | Express adapter | `/api/v1/community/blog-feed-state` | `routes/community.js:63` |
| PUT | `/api/community/visibility/:source/:id` | Express adapter | `/api/v1/community/visibility/:source/:id` | `routes/community.js:68` |
| GET | `/api/community/feed` | Express adapter | `/api/v1/community/feed` | `routes/community.js:69` |
| GET | `/api/community/authors/:handle` | Express adapter | `/api/v1/community/authors/:handle` | `routes/community.js:70` |
| GET | `/api/community/authors/:handle/relationship` | Express adapter | `/api/v1/community/authors/:handle/relationship` | `routes/community.js:71` |
| PUT | `/api/community/authors/:handle/follow` | Express adapter | `/api/v1/community/authors/:handle/follow` | `routes/community.js:72` |
| POST | `/api/community/preview` | Express adapter | `/api/v1/community/preview` | `routes/community.js:76` |
| GET | `/api/community/notebook-copy` | Express adapter | `/api/v1/community/notebook-copy` | `routes/community.js:77` |
| PUT | `/api/community/posts/:id/blog` | Express adapter | `/api/v1/community/posts/:id/blog` | `routes/community.js:86` |
| POST | `/api/community/posts` | Express adapter | `/api/v1/community/posts` | `routes/community.js:87` |
| GET | `/api/community/posts/:id` | Express adapter | `/api/v1/community/posts/:id` | `routes/community.js:88` |
| DELETE | `/api/community/posts/:id` | Express adapter | `/api/v1/community/posts/:id` | `routes/community.js:89` |
| PUT | `/api/community/posts/:id` | Express adapter | `/api/v1/community/posts/:id` | `routes/community.js:90` |
| GET | `/api/community/posts/:id/comments` | Express adapter | `/api/v1/community/posts/:id/comments` | `routes/community.js:91` |
| POST | `/api/community/posts/:id/comments` | Express adapter | `/api/v1/community/posts/:id/comments` | `routes/community.js:92` |
| DELETE | `/api/community/comments/:id` | Express adapter | `/api/v1/community/comments/:id` | `routes/community.js:93` |
| POST | `/api/community/posts/:id/report` | Express adapter | `/api/v1/community/posts/:id/report` | `routes/community.js:94` |
| GET | `/api/community/moderation` | Express adapter | `/api/v1/community/moderation` | `routes/community.js:95` |
| POST | `/api/community/posts/:id/moderation` | Express adapter | `/api/v1/community/posts/:id/moderation` | `routes/community.js:96` |
| GET | `/quran/api/community/me` | Express adapter | `/api/v1/community/me` | `routes/community.js:26` |
| GET | `/quran/api/community/email-preferences` | Express adapter | `/api/v1/community/email-preferences` | `routes/community.js:32` |
| PUT | `/quran/api/community/email-preferences` | Express adapter | `/api/v1/community/email-preferences` | `routes/community.js:33` |
| GET | `/quran/api/community/alerts` | Express adapter | `/api/v1/community/alerts` | `routes/community.js:35` |
| PUT | `/quran/api/community/alerts/read` | Express adapter | `/api/v1/community/alerts/read` | `routes/community.js:36` |
| GET | `/quran/api/community/me/followers` | Express adapter | `/api/v1/community/me/followers` | `routes/community.js:37` |
| GET | `/quran/api/community/profile/handle-availability` | Express adapter | `/api/v1/community/profile/handle-availability` | `routes/community.js:38` |
| PUT | `/quran/api/community/profile` | Express adapter | `/api/v1/community/profile` | `routes/community.js:39` |
| PUT | `/quran/api/community/likes/:source/:id` | Express adapter | `/api/v1/community/likes/:source/:id` | `routes/community.js:40` |
| POST | `/quran/api/community/media` | Express adapter | `/api/v1/community/media` | `routes/community.js:43` |
| GET | `/quran/api/community/source-preview-image` | Express adapter | `/api/v1/community/source-preview-image` | `routes/community.js:45` |
| GET | `/quran/api/community/link-preview-image` | Express adapter | `/api/v1/community/link-preview-image` | `routes/community.js:50` |
| GET | `/quran/api/community/link-preview` | Express adapter | `/api/v1/community/link-preview` | `routes/community.js:55` |
| POST | `/quran/api/community/link-preview` | Express adapter | `/api/v1/community/link-preview` | `routes/community.js:56` |
| PUT | `/quran/api/community/votes/:source/:id` | Express adapter | `/api/v1/community/votes/:source/:id` | `routes/community.js:57` |
| PUT | `/quran/api/community/reposts/:source/:id` | Express adapter | `/api/v1/community/reposts/:source/:id` | `routes/community.js:58` |
| GET | `/quran/api/community/discussion/:source/:id` | Express adapter | `/api/v1/community/discussion/:source/:id` | `routes/community.js:59` |
| POST | `/quran/api/community/discussion/:source/:id` | Express adapter | `/api/v1/community/discussion/:source/:id` | `routes/community.js:60` |
| GET | `/quran/api/community/contributors` | Express adapter | `/api/v1/community/contributors` | `routes/community.js:61` |
| GET | `/quran/api/community/authors` | Express adapter | `/api/v1/community/authors` | `routes/community.js:62` |
| GET | `/quran/api/community/blog-feed-state` | Express adapter | `/api/v1/community/blog-feed-state` | `routes/community.js:63` |
| PUT | `/quran/api/community/visibility/:source/:id` | Express adapter | `/api/v1/community/visibility/:source/:id` | `routes/community.js:68` |
| GET | `/quran/api/community/feed` | Express adapter | `/api/v1/community/feed` | `routes/community.js:69` |
| GET | `/quran/api/community/authors/:handle` | Express adapter | `/api/v1/community/authors/:handle` | `routes/community.js:70` |
| GET | `/quran/api/community/authors/:handle/relationship` | Express adapter | `/api/v1/community/authors/:handle/relationship` | `routes/community.js:71` |
| PUT | `/quran/api/community/authors/:handle/follow` | Express adapter | `/api/v1/community/authors/:handle/follow` | `routes/community.js:72` |
| POST | `/quran/api/community/preview` | Express adapter | `/api/v1/community/preview` | `routes/community.js:76` |
| GET | `/quran/api/community/notebook-copy` | Express adapter | `/api/v1/community/notebook-copy` | `routes/community.js:77` |
| PUT | `/quran/api/community/posts/:id/blog` | Express adapter | `/api/v1/community/posts/:id/blog` | `routes/community.js:86` |
| POST | `/quran/api/community/posts` | Express adapter | `/api/v1/community/posts` | `routes/community.js:87` |
| GET | `/quran/api/community/posts/:id` | Express adapter | `/api/v1/community/posts/:id` | `routes/community.js:88` |
| DELETE | `/quran/api/community/posts/:id` | Express adapter | `/api/v1/community/posts/:id` | `routes/community.js:89` |
| PUT | `/quran/api/community/posts/:id` | Express adapter | `/api/v1/community/posts/:id` | `routes/community.js:90` |
| GET | `/quran/api/community/posts/:id/comments` | Express adapter | `/api/v1/community/posts/:id/comments` | `routes/community.js:91` |
| POST | `/quran/api/community/posts/:id/comments` | Express adapter | `/api/v1/community/posts/:id/comments` | `routes/community.js:92` |
| DELETE | `/quran/api/community/comments/:id` | Express adapter | `/api/v1/community/comments/:id` | `routes/community.js:93` |
| POST | `/quran/api/community/posts/:id/report` | Express adapter | `/api/v1/community/posts/:id/report` | `routes/community.js:94` |
| GET | `/quran/api/community/moderation` | Express adapter | `/api/v1/community/moderation` | `routes/community.js:95` |
| POST | `/quran/api/community/posts/:id/moderation` | Express adapter | `/api/v1/community/posts/:id/moderation` | `routes/community.js:96` |
| GET | `/notebook/shared/:token` | SolidStart, same URL | `/api/v1/notebook/shared/:token` | `app.js:653` |
| GET | `/quran/notebook/shared/:token` | SolidStart, same URL | `/api/v1/notebook/shared/:token` | `app.js:653` |
| GET | `/notebook` | SolidStart, same URL | `/api/v1/notebook` | `app.js:654` |
| GET | `/quran/notebook` | SolidStart, same URL | `/api/v1/notebook` | `app.js:654` |
| GET | `/api/notebook/floating` | Express adapter | `/api/v1/notebook/floating` | `routes/notebook.js:25` |
| PUT | `/api/notebook/floating` | Express adapter | `/api/v1/notebook/floating` | `routes/notebook.js:31` |
| GET | `/api/notebook/ayah` | Express adapter | `/api/v1/notebook/ayah` | `routes/notebook.js:37` |
| GET | `/api/notebook/attachment` | Express adapter | `/api/v1/notebook/attachment` | `routes/notebook.js:48` |
| GET | `/api/notebook/associated` | Express adapter | `/api/v1/notebook/associated` | `routes/notebook.js:58` |
| GET | `/api/notebook/share` | Express adapter | `/api/v1/notebook/share` | `routes/notebook.js:61` |
| POST | `/api/notebook/share` | Express adapter | `/api/v1/notebook/share` | `routes/notebook.js:64` |
| DELETE | `/api/notebook/share` | Express adapter | `/api/v1/notebook/share` | `routes/notebook.js:67` |
| GET | `/api/notebook/drive/shadow` | Express adapter | `/api/v1/notebook/drive/shadow` | `routes/notebook.js:70` |
| PUT | `/api/notebook/drive/shadow` | Express adapter | `/api/v1/notebook/drive/shadow` | `routes/notebook.js:73` |
| GET | `/api/notebook/drive` | Express adapter | `/api/v1/notebook/drive` | `routes/notebook.js:76` |
| POST | `/api/notebook/drive/connect` | Express adapter | `/api/v1/notebook/drive/connect` | `routes/notebook.js:79` |
| POST | `/api/notebook/drive/import` | Express adapter | `/api/v1/notebook/drive/import` | `routes/notebook.js:90` |
| POST | `/api/notebook/drive/migrate` | Express adapter | `/api/v1/notebook/drive/migrate` | `routes/notebook.js:93` |
| DELETE | `/api/notebook/drive` | Express adapter | `/api/v1/notebook/drive` | `routes/notebook.js:96` |
| GET | `/api/notebook/tags` | Express adapter | `/api/v1/notebook/tags` | `routes/notebook.js:99` |
| GET | `/api/notebook/stats` | Express adapter | `/api/v1/notebook/stats` | `routes/notebook.js:102` |
| GET | `/api/notebook/links` | Express adapter | `/api/v1/notebook/links` | `routes/notebook.js:105` |
| POST | `/api/notebook/download` | Express adapter | `/api/v1/notebook/download` | `routes/notebook.js:108` |
| GET | `/api/notebook/download` | Express adapter | `/api/v1/notebook/download` | `routes/notebook.js:111` |
| GET | `/api/notebook` | Express adapter | `/api/v1/notebook` | `routes/notebook.js:117` |
| PUT | `/api/notebook` | Express adapter | `/api/v1/notebook` | `routes/notebook.js:135` |
| DELETE | `/api/notebook` | Express adapter | `/api/v1/notebook` | `routes/notebook.js:138` |
| POST | `/api/notebook/status` | Express adapter | `/api/v1/notebook/status` | `routes/notebook.js:141` |
| POST | `/api/notebook/expand` | Express adapter | `/api/v1/notebook/expand` | `routes/notebook.js:144` |
| POST | `/api/notebook/auto-expand` | Express adapter | `/api/v1/notebook/auto-expand` | `routes/notebook.js:147` |
| POST | `/api/notebook/content-preview` | Express adapter | `/api/v1/notebook/content-preview` | `routes/notebook.js:151` |
| POST | `/api/notebook/preview` | Express adapter | `/api/v1/notebook/preview` | `routes/notebook.js:164` |
| GET | `/quran/api/notebook/floating` | Express adapter | `/api/v1/notebook/floating` | `routes/notebook.js:25` |
| PUT | `/quran/api/notebook/floating` | Express adapter | `/api/v1/notebook/floating` | `routes/notebook.js:31` |
| GET | `/quran/api/notebook/ayah` | Express adapter | `/api/v1/notebook/ayah` | `routes/notebook.js:37` |
| GET | `/quran/api/notebook/attachment` | Express adapter | `/api/v1/notebook/attachment` | `routes/notebook.js:48` |
| GET | `/quran/api/notebook/associated` | Express adapter | `/api/v1/notebook/associated` | `routes/notebook.js:58` |
| GET | `/quran/api/notebook/share` | Express adapter | `/api/v1/notebook/share` | `routes/notebook.js:61` |
| POST | `/quran/api/notebook/share` | Express adapter | `/api/v1/notebook/share` | `routes/notebook.js:64` |
| DELETE | `/quran/api/notebook/share` | Express adapter | `/api/v1/notebook/share` | `routes/notebook.js:67` |
| GET | `/quran/api/notebook/drive/shadow` | Express adapter | `/api/v1/notebook/drive/shadow` | `routes/notebook.js:70` |
| PUT | `/quran/api/notebook/drive/shadow` | Express adapter | `/api/v1/notebook/drive/shadow` | `routes/notebook.js:73` |
| GET | `/quran/api/notebook/drive` | Express adapter | `/api/v1/notebook/drive` | `routes/notebook.js:76` |
| POST | `/quran/api/notebook/drive/connect` | Express adapter | `/api/v1/notebook/drive/connect` | `routes/notebook.js:79` |
| POST | `/quran/api/notebook/drive/import` | Express adapter | `/api/v1/notebook/drive/import` | `routes/notebook.js:90` |
| POST | `/quran/api/notebook/drive/migrate` | Express adapter | `/api/v1/notebook/drive/migrate` | `routes/notebook.js:93` |
| DELETE | `/quran/api/notebook/drive` | Express adapter | `/api/v1/notebook/drive` | `routes/notebook.js:96` |
| GET | `/quran/api/notebook/tags` | Express adapter | `/api/v1/notebook/tags` | `routes/notebook.js:99` |
| GET | `/quran/api/notebook/stats` | Express adapter | `/api/v1/notebook/stats` | `routes/notebook.js:102` |
| GET | `/quran/api/notebook/links` | Express adapter | `/api/v1/notebook/links` | `routes/notebook.js:105` |
| POST | `/quran/api/notebook/download` | Express adapter | `/api/v1/notebook/download` | `routes/notebook.js:108` |
| GET | `/quran/api/notebook/download` | Express adapter | `/api/v1/notebook/download` | `routes/notebook.js:111` |
| GET | `/quran/api/notebook` | Express adapter | `/api/v1/notebook` | `routes/notebook.js:117` |
| PUT | `/quran/api/notebook` | Express adapter | `/api/v1/notebook` | `routes/notebook.js:135` |
| DELETE | `/quran/api/notebook` | Express adapter | `/api/v1/notebook` | `routes/notebook.js:138` |
| POST | `/quran/api/notebook/status` | Express adapter | `/api/v1/notebook/status` | `routes/notebook.js:141` |
| POST | `/quran/api/notebook/expand` | Express adapter | `/api/v1/notebook/expand` | `routes/notebook.js:144` |
| POST | `/quran/api/notebook/auto-expand` | Express adapter | `/api/v1/notebook/auto-expand` | `routes/notebook.js:147` |
| POST | `/quran/api/notebook/content-preview` | Express adapter | `/api/v1/notebook/content-preview` | `routes/notebook.js:151` |
| POST | `/quran/api/notebook/preview` | Express adapter | `/api/v1/notebook/preview` | `routes/notebook.js:164` |
| GET | `/api/bookmarks` | Express adapter | `/api/v1/bookmarks` | `routes/bookmarks.js:14` |
| POST | `/api/bookmarks/list` | Express adapter | `/api/v1/bookmarks/list` | `routes/bookmarks.js:28` |
| POST | `/api/bookmarks/list-headings` | Express adapter | `/api/v1/bookmarks/list-headings` | `routes/bookmarks.js:71` |
| POST | `/api/bookmarks/list-tafsirs` | Express adapter | `/api/v1/bookmarks/list-tafsirs` | `routes/bookmarks.js:103` |
| POST | `/api/bookmarks/metadata` | Express adapter | `/api/v1/bookmarks/metadata` | `routes/bookmarks.js:127` |
| GET | `/api/user-settings` | Express adapter | `/api/v1/user-settings` | `routes/userSettings.js:45` |
| PUT | `/api/user-settings` | Express adapter | `/api/v1/user-settings` | `routes/userSettings.js:54` |
| GET | `/quran/api/user-settings` | Express adapter | `/api/v1/user-settings` | `routes/userSettings.js:45` |
| PUT | `/quran/api/user-settings` | Express adapter | `/api/v1/user-settings` | `routes/userSettings.js:54` |
| GET | `/quran/api/memorization/ayahs` | Express adapter | `/api/v1/memorization/ayahs` | `routes/quranMemorization.js:96` |
| GET | `/quran/api/memorization/ayahs/:surah/:ayah` | Express adapter | `/api/v1/memorization/ayahs/:surah/:ayah` | `routes/quranMemorization.js:101` |
| PUT | `/quran/api/memorization/ayahs/:surah/:ayah/state` | Express adapter | `/api/v1/memorization/ayahs/:surah/:ayah/state` | `routes/quranMemorization.js:106` |
| GET | `/quran/api/memorization/surahs/core` | Express adapter | `/api/v1/memorization/surahs/core` | `routes/quranMemorization.js:117` |
| GET | `/quran/api/memorization/surahs/states` | Express adapter | `/api/v1/memorization/surahs/states` | `routes/quranMemorization.js:122` |
| PUT | `/quran/api/memorization/surahs/:surah/state` | Express adapter | `/api/v1/memorization/surahs/:surah/state` | `routes/quranMemorization.js:127` |
| PUT | `/quran/api/memorization/pages/:page/state` | Express adapter | `/api/v1/memorization/pages/:page/state` | `routes/quranMemorization.js:136` |
| PUT | `/quran/api/memorization/progress/groups/state` | Express adapter | `/api/v1/memorization/progress/groups/state` | `routes/quranMemorization.js:145` |
| PUT | `/quran/api/memorization/surahs/:surah/core` | Express adapter | `/api/v1/memorization/surahs/:surah/core` | `routes/quranMemorization.js:154` |
| POST | `/quran/api/memorization/onboarding` | Express adapter | `/api/v1/memorization/onboarding` | `routes/quranMemorization.js:159` |
| POST | `/quran/api/memorization/ayahs/:surah/:ayah/activity` | Express adapter | `/api/v1/memorization/ayahs/:surah/:ayah/activity` | `routes/quranMemorization.js:183` |
| POST | `/quran/api/memorization/ayahs/:surah/:ayah/memorized` | Express adapter | `/api/v1/memorization/ayahs/:surah/:ayah/memorized` | `routes/quranMemorization.js:194` |
| POST | `/quran/api/memorization/ayahs/:surah/:ayah/reviews` | Express adapter | `/api/v1/memorization/ayahs/:surah/:ayah/reviews` | `routes/quranMemorization.js:205` |
| POST | `/quran/api/memorization/review/sessions/:session/undo` | Express adapter | `/api/v1/memorization/review/sessions/:session/undo` | `routes/quranMemorization.js:237` |
| GET | `/quran/api/memorization/collections/:collection` | Express adapter | `/api/v1/memorization/collections/:collection` | `routes/quranMemorization.js:246` |
| GET | `/quran/api/memorization/progress` | Express adapter | `/api/v1/memorization/progress` | `routes/quranMemorization.js:251` |
| GET | `/quran/api/memorization/progress/groups` | Express adapter | `/api/v1/memorization/progress/groups` | `routes/quranMemorization.js:256` |
| POST | `/quran/api/memorization/review/sessions` | Express adapter | `/api/v1/memorization/review/sessions` | `routes/quranMemorization.js:264` |
| GET | `/quran/api/memorization/review/sessions/active` | Express adapter | `/api/v1/memorization/review/sessions/active` | `routes/quranMemorization.js:278` |
| GET | `/quran/api/memorization/review/sessions/paused` | Express adapter | `/api/v1/memorization/review/sessions/paused` | `routes/quranMemorization.js:283` |
| GET | `/quran/api/memorization/review/sessions/open` | Express adapter | `/api/v1/memorization/review/sessions/open` | `routes/quranMemorization.js:288` |
| POST | `/quran/api/memorization/review/sessions/:session/pause` | Express adapter | `/api/v1/memorization/review/sessions/:session/pause` | `routes/quranMemorization.js:293` |
| POST | `/quran/api/memorization/review/sessions/:session/resume` | Express adapter | `/api/v1/memorization/review/sessions/:session/resume` | `routes/quranMemorization.js:298` |
| POST | `/quran/api/memorization/review/sessions/:session/end` | Express adapter | `/api/v1/memorization/review/sessions/:session/end` | `routes/quranMemorization.js:303` |
| GET | `/quran/api/memorization/review/stats` | Express adapter | `/api/v1/memorization/review/stats` | `routes/quranMemorization.js:308` |
| POST | `/quran/api/memorization/fsrs/optimize` | Express adapter | `/api/v1/memorization/fsrs/optimize` | `routes/quranMemorization.js:313` |
| GET | `/quran/api/memorization/review/active/:surah/:ayah/reviewed` | Express adapter | `/api/v1/memorization/review/active/:surah/:ayah/reviewed` | `routes/quranMemorization.js:332` |
| GET | `/quran/api/memorization/review/sessions/:session/next` | Express adapter | `/api/v1/memorization/review/sessions/:session/next` | `routes/quranMemorization.js:343` |
| POST | `/quran/api/memorization/pages/:page/transcribe` | Express adapter | `/api/v1/memorization/pages/:page/transcribe` | `routes/quranMemorization.js:348` |
| GET | `/api/payments/config` | Express adapter | `/api/v1/payments/config` | `routes/payments.js:38` |
| GET | `/api/payments/summary` | Express adapter | `/api/v1/payments/summary` | `routes/payments.js:43` |
| POST | `/api/payments/checkout` | Express adapter | `/api/v1/payments/checkout` | `routes/payments.js:58` |
| POST | `/api/payments/content-translation-checkout` | Express adapter | `/api/v1/payments/content-translation-checkout` | `routes/payments.js:69` |
| DELETE | `/api/payments/content-translation-checkout/:sessionId` | Express adapter | `/api/v1/payments/content-translation-checkout/:sessionId` | `routes/payments.js:84` |
| POST | `/api/payments/portal` | Express adapter | `/api/v1/payments/portal` | `routes/payments.js:90` |
| POST | `/api/payments/checkout-session/:sessionId` | Express adapter | `/api/v1/payments/checkout-session/:sessionId` | `routes/payments.js:96` |
| PUT | `/api/payments/auto-recharge` | Express adapter | `/api/v1/payments/auto-recharge` | `routes/payments.js:102` |
| POST | `/api/payments/webhook` | Express adapter | `/api/v1/payments/webhook` | `routes/payments.js:108` |
| GET | `/api/payments/languages` | Express adapter | `/api/v1/payments/languages` | `routes/payments.js:127` |
| GET | `/quran/api/payments/config` | Express adapter | `/api/v1/payments/config` | `routes/payments.js:38` |
| GET | `/quran/api/payments/summary` | Express adapter | `/api/v1/payments/summary` | `routes/payments.js:43` |
| POST | `/quran/api/payments/checkout` | Express adapter | `/api/v1/payments/checkout` | `routes/payments.js:58` |
| POST | `/quran/api/payments/content-translation-checkout` | Express adapter | `/api/v1/payments/content-translation-checkout` | `routes/payments.js:69` |
| DELETE | `/quran/api/payments/content-translation-checkout/:sessionId` | Express adapter | `/api/v1/payments/content-translation-checkout/:sessionId` | `routes/payments.js:84` |
| POST | `/quran/api/payments/portal` | Express adapter | `/api/v1/payments/portal` | `routes/payments.js:90` |
| POST | `/quran/api/payments/checkout-session/:sessionId` | Express adapter | `/api/v1/payments/checkout-session/:sessionId` | `routes/payments.js:96` |
| PUT | `/quran/api/payments/auto-recharge` | Express adapter | `/api/v1/payments/auto-recharge` | `routes/payments.js:102` |
| POST | `/quran/api/payments/webhook` | Express adapter | `/api/v1/payments/webhook` | `routes/payments.js:108` |
| GET | `/quran/api/payments/languages` | Express adapter | `/api/v1/payments/languages` | `routes/payments.js:127` |
| GET | `/api/content-translations/estimate` | Express adapter | `/api/v1/content-translations/estimate` | `routes/contentTranslations.js:60` |
| GET | `/api/content-translations/available` | Express adapter | `/api/v1/content-translations/available` | `routes/contentTranslations.js:67` |
| POST | `/api/content-translations` | Express adapter | `/api/v1/content-translations` | `routes/contentTranslations.js:73` |
| GET | `/api/content-translations/languages` | Express adapter | `/api/v1/content-translations/languages` | `routes/contentTranslations.js:95` |
| GET | `/quran/api/content-translations/estimate` | Express adapter | `/api/v1/content-translations/estimate` | `routes/contentTranslations.js:60` |
| GET | `/quran/api/content-translations/available` | Express adapter | `/api/v1/content-translations/available` | `routes/contentTranslations.js:67` |
| POST | `/quran/api/content-translations` | Express adapter | `/api/v1/content-translations` | `routes/contentTranslations.js:73` |
| GET | `/quran/api/content-translations/languages` | Express adapter | `/api/v1/content-translations/languages` | `routes/contentTranslations.js:95` |
| GET | `/error` | HTTP handler | Preserve status, headers and representation | `app.js:674` |
| GET | `/quran/error` | HTTP handler | Preserve status, headers and representation | `app.js:674` |
| GET | `/error/:status` | HTTP handler | Preserve status, headers and representation | `app.js:674` |
| GET | `/error/:status/*` | HTTP handler | Preserve status, headers and representation | `app.js:674` |
| GET | `/quran/error/:status` | HTTP handler | Preserve status, headers and representation | `app.js:674` |
| GET | `/quran/error/:status/*` | HTTP handler | Preserve status, headers and representation | `app.js:674` |
| GET | `/api/blog` | Express adapter | `/api/v1/pages/blog` | `routes/blog.js:13` |
| GET | `/api/blog/feed` | Express adapter | `/api/v1/pages/blog/feed` | `routes/blog.js:58` |
| GET | `/api/blog/rss` | Express adapter | `/api/v1/pages/blog/rss` | `routes/blog.js:70` |
| GET | `/api/blog/Attachments/*` | Express adapter | `/api/v1/pages/blog/Attachments/*` | `routes/blog.js:83` |
| GET | `/api/blog/:title` | Express adapter | `/api/v1/pages/blog/:title` | `routes/blog.js:91` |
| GET | `/quran/api/tafsir/:tafsir/juz/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/tafsir.js:56` |
| GET | `/quran/api/tafsir/:tafsir/manzil/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/tafsir.js:80` |
| GET | `/quran/api/tafsir/:tafsir` | Express adapter | `/api/v1/pages/quran/tafsir/:tafsir` | `routes/tafsir.js:99` |
| GET | `/quran/api/tafsir/:tafsir/introduction` | Express adapter | `/api/v1/pages/quran/tafsir/:tafsir/introduction` | `routes/tafsir.js:110` |
| GET | `/quran/api/tafsir/:tafsir/quran::surah::start-:end` | Express adapter | `/api/v1/pages/quran/tafsir/:tafsir/quran::surah::start-:end` | `routes/tafsir.js:163` |
| GET | `/quran/api/tafsir/:tafsir/quran::surah::start` | Express adapter | `/api/v1/pages/quran/tafsir/:tafsir/quran::surah::start` | `routes/tafsir.js:164` |
| GET | `/quran/api/tafsir/:tafsir/:surah` | HTTP redirect | Resolve legacy Location, query and status | `routes/tafsir.js:166` |
| GET | `/quran/api/tafsir/:tafsir/:surah/:section/:subsection` | HTTP redirect | Resolve legacy Location, query and status | `routes/tafsir.js:189` |
| GET | `/quran/api/tafsir/:tafsir/:surah/:section` | Express adapter | `/api/v1/pages/quran/tafsir/:tafsir/:surah/:section` | `routes/tafsir.js:209` |
| GET | `/api/autocomplete` | Express adapter | `/api/v1/pages/autocomplete` | `routes/search.js:504` |
| GET | `/api/quran/autocomplete` | Express adapter | `/api/v1/pages/quran/autocomplete` | `routes/search.js:504` |
| GET | `/api/autocomplete/similar-hadiths` | Express adapter | `/api/v1/pages/autocomplete/similar-hadiths` | `routes/search.js:535` |
| GET | `/api/autocomplete/primary-narrators` | Express adapter | `/api/v1/pages/autocomplete/primary-narrators` | `routes/search.js:556` |
| GET | `/api/autocomplete/sharh-titles` | Express adapter | `/api/v1/pages/autocomplete/sharh-titles` | `routes/search.js:570` |
| GET | `/api/autocomplete/bilingual-pairs` | Express adapter | `/api/v1/pages/autocomplete/bilingual-pairs` | `routes/search.js:584` |
| GET | `/api/reinit` | Express adapter | `/api/v1/pages/reinit` | `routes/search.js:601` |
| ALL | `/api/do/:id` | Express adapter | `/api/v1/pages/do/:id` | `routes/search.js:612` |
| ALL | `/api/quran/do/:id` | Express adapter | `/api/v1/pages/quran/do/:id` | `routes/search.js:612` |
| GET | `/api/sitemap.txt` | Express adapter | `/api/v1/pages/sitemap.txt` | `routes/search.js:651` |
| GET | `/api/quran/sitemap.txt` | Express adapter | `/api/v1/pages/quran/sitemap.txt` | `routes/search.js:655` |
| GET | `/api/sitemap.xml` | Express adapter | `/api/v1/pages/sitemap.xml` | `routes/search.js:659` |
| GET | `/api/quran/sitemap.xml` | Express adapter | `/api/v1/pages/quran/sitemap.xml` | `routes/search.js:672` |
| GET | `/api/sitemap-updates.xml` | Express adapter | `/api/v1/pages/sitemap-updates.xml` | `routes/search.js:676` |
| GET | `/api/sitemap-:page(\d+).txt` | Express adapter | `/api/v1/pages/sitemap-:page(\d+).txt` | `routes/search.js:688` |
| GET | `/api/quran/sitemap-:page(\d+).txt` | Express adapter | `/api/v1/pages/quran/sitemap-:page(\d+).txt` | `routes/search.js:702` |
| GET | `/api → REGEX /^\/quran(?:\/page\/\d+\|\/(?:[a-z][\w-]*\/)?\d+\/\d+\|(?:\/[a-z][\w-]*\/quran)?:\d+:\d+(?:-\d+)?)$/i` | Conditional reader | Delegate to matched Quran page resource | `routes/search.js:1304` |
| GET | `/api/reminders/sunnah` | Express adapter | `/api/v1/pages/reminders/sunnah` | `routes/search.js:1354` |
| GET | `/api` | Express adapter | `/api/v1/pages` | `routes/search.js:1373` |
| GET | `/api/passage::surah::ayah1-:ayah2` | Express adapter | `/api/v1/pages/passage::surah::ayah1-:ayah2` | `routes/search.js:1419` |
| GET | `/api/passage::surah::ayah1` | Express adapter | `/api/v1/pages/passage::surah::ayah1` | `routes/search.js:1423` |
| USE | `/api/quran/corpus` | HTTP middleware | CORS preflight or continue | `routes/search.js:1433` |
| USE | `/api/quran-corpus` | HTTP middleware | CORS preflight or continue | `routes/search.js:1433` |
| GET | `/api/quran/study-templates.js` | Express adapter | `/api/v1/pages/quran/study-templates.js` | `routes/search.js:1441` |
| GET | `/api/quran/relationships` | Express adapter | `/api/v1/pages/quran/relationships` | `routes/search.js:1444` |
| GET | `/api/quran/introductions/:alias` | Express adapter | `/api/v1/pages/quran/introductions/:alias` | `routes/search.js:1447` |
| GET | `/api/quran/corpus-chapter/:surah` | Express adapter | `/api/v1/pages/quran/corpus-chapter/:surah` | `routes/search.js:1453` |
| GET | `/api/quran/study-index` | Express adapter | `/api/v1/pages/quran/study-index` | `routes/search.js:1461` |
| GET | `/api/quran/text/:script/:part` | Express adapter | `/api/v1/pages/quran/text/:script/:part` | `routes/search.js:1466` |
| GET | `/api/quran/script/:script` | Express adapter | `/api/v1/pages/quran/script/:script` | `routes/search.js:1475` |
| GET | `/api/quran/corpus/:surah/:sectionNum` | Express adapter | `/api/v1/pages/quran/corpus/:surah/:sectionNum` | `routes/search.js:1489` |
| GET | `/api/quran-corpus/:surah/:sectionNum` | Express adapter | `/api/v1/pages/quran-corpus/:surah/:sectionNum` | `routes/search.js:1489` |
| GET | `/api/:bookAlias::num` | Express adapter | `/api/v1/pages/:bookAlias::num` | `routes/search.js:1741` |
| GET | `/api/:bookAlias/random` | Express adapter | `/api/v1/pages/:bookAlias/random` | `routes/search.js:2494` |
| GET | `/api/:bookAlias.:format(json\|epub)` | Express adapter | `/api/v1/pages/:bookAlias.:format(json\|epub)` | `routes/search.js:2567` |
| GET | `/api/quran/:translationAlias.:format(json\|epub)` | Express adapter | `/api/v1/pages/quran/:translationAlias.:format(json\|epub)` | `routes/search.js:2569` |
| GET | `/api/quran` | Express adapter | `/api/v1/pages/quran` | `routes/search.js:2571` |
| GET | `/api/quran/navigation` | Express adapter | `/api/v1/pages/quran/navigation` | `routes/search.js:2600` |
| GET | `/api/quran/navigate` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:2601` |
| GET | `/api/quran/review` | Express adapter | `/api/v1/pages/quran/review` | `routes/search.js:2603` |
| GET | `/api/quran/memorization-pages` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:2630` |
| GET | `/api/quran/progress` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:2634` |
| GET | `/api/quran/mushaf-templates.js` | Express adapter | `/api/v1/pages/quran/mushaf-templates.js` | `routes/search.js:2641` |
| GET | `/api/quran/page-outlines/:surah` | Express adapter | `/api/v1/pages/quran/page-outlines/:surah` | `routes/search.js:2651` |
| GET | `/api/quran/page` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3014` |
| GET | `/api/quran/page/:page` | Express adapter | `/api/v1/pages/quran/page/:page` | `routes/search.js:3034` |
| GET | `/api/quran/page-data/:page` | Express adapter | `/api/v1/pages/quran/page-data/:page` | `routes/search.js:3035` |
| GET | `/api/quran/page-batch/:pages` | Express adapter | `/api/v1/pages/quran/page-batch/:pages` | `routes/search.js:3041` |
| GET | `/api/:bookAlias` | Express adapter | `/api/v1/pages/:bookAlias` | `routes/search.js:3123` |
| GET | `/api/quran/juz/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3272` |
| GET | `/api/quran/manzil/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3298` |
| GET | `/api/quran/:commentaryAlias` | Express adapter | `/api/v1/pages/quran/:commentaryAlias` | `routes/search.js:3319` |
| GET | `/api/:bookAlias/introduction` | Express adapter | `/api/v1/pages/:bookAlias/introduction` | `routes/search.js:3458` |
| GET | `/api/:bookAlias/:chapterNum` | Express adapter | `/api/v1/pages/:bookAlias/:chapterNum` | `routes/search.js:3492` |
| GET | `/api/quran/:translationAlias/introduction` | Express adapter | `/api/v1/pages/quran/:translationAlias/introduction` | `routes/search.js:3663` |
| GET | `/api/quran/:translationAlias/juz/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3687` |
| GET | `/api/quran/:translationAlias/manzil/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3716` |
| GET | `/api/quran/:translationAlias/quran::surah::ayah1-:ayah2` | Express adapter | `/api/v1/pages/quran/:translationAlias/quran::surah::ayah1-:ayah2` | `routes/search.js:3758` |
| GET | `/api/quran/:translationAlias/quran::surah::ayah1` | Express adapter | `/api/v1/pages/quran/:translationAlias/quran::surah::ayah1` | `routes/search.js:3759` |
| GET | `/api/quran/:translationAlias/:chapterNum/:sectionNum/:subsectionNum` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3761` |
| GET | `/api/quran/:translationAlias/:chapterNum/:sectionNum` | Express adapter | `/api/v1/pages/quran/:translationAlias/:chapterNum/:sectionNum` | `routes/search.js:3782` |
| GET | `/api/quran/:translationAlias/:chapterNum` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3800` |
| GET | `/api/:bookAlias/:chapterNum/:sectionNum` | Express adapter | `/api/v1/pages/:bookAlias/:chapterNum/:sectionNum` | `routes/search.js:3836` |
| GET | `/api/:bookAlias/:chapterNum/:sectionNum/:subsectionNum` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:4135` |
| USE | `/quran/api/*` | Rewrite then dispatch | Insert /quran before remainder; use corresponding root search-router row | `lib/InfiniteScrollApiRoutes.js:12` |
| GET | `/autocomplete` | HTTP adapter | `/api/v1/reader/autocomplete` | `routes/search.js:504` |
| GET | `/quran/autocomplete` | HTTP adapter | `/api/v1/reader/quran/autocomplete` | `routes/search.js:504` |
| GET | `/autocomplete/similar-hadiths` | HTTP adapter | `/api/v1/reader/autocomplete/similar-hadiths` | `routes/search.js:535` |
| GET | `/autocomplete/primary-narrators` | HTTP adapter | `/api/v1/reader/autocomplete/primary-narrators` | `routes/search.js:556` |
| GET | `/autocomplete/sharh-titles` | HTTP adapter | `/api/v1/reader/autocomplete/sharh-titles` | `routes/search.js:570` |
| GET | `/autocomplete/bilingual-pairs` | HTTP adapter | `/api/v1/reader/autocomplete/bilingual-pairs` | `routes/search.js:584` |
| GET | `/reinit` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:601` |
| ALL | `/do/:id` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:612` |
| ALL | `/quran/do/:id` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:612` |
| GET | `/sitemap.txt` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:651` |
| GET | `/quran/sitemap.txt` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:655` |
| GET | `/sitemap.xml` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:659` |
| GET | `/quran/sitemap.xml` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:672` |
| GET | `/sitemap-updates.xml` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:676` |
| GET | `/sitemap-:page(\d+).txt` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:688` |
| GET | `/quran/sitemap-:page(\d+).txt` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:702` |
| GET | `/ → REGEX /^\/quran(?:\/page\/\d+\|\/(?:[a-z][\w-]*\/)?\d+\/\d+\|(?:\/[a-z][\w-]*\/quran)?:\d+:\d+(?:-\d+)?)$/i` | Conditional reader | Delegate to matched Quran page resource | `routes/search.js:1304` |
| GET | `/reminders/sunnah` | HTTP adapter | `/api/v1/reader/reminders/sunnah` | `routes/search.js:1354` |
| GET | `/` | SolidStart, same URL | `/api/v1/pages` | `routes/search.js:1373` |
| GET | `/passage::surah::ayah1-:ayah2` | SolidStart, same URL | `/api/v1/pages/passage::surah::ayah1-:ayah2` | `routes/search.js:1419` |
| GET | `/passage::surah::ayah1` | SolidStart, same URL | `/api/v1/pages/passage::surah::ayah1` | `routes/search.js:1423` |
| USE | `/quran/corpus` | HTTP middleware | CORS preflight or continue | `routes/search.js:1433` |
| USE | `/quran-corpus` | HTTP middleware | CORS preflight or continue | `routes/search.js:1433` |
| GET | `/quran/study-templates.js` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:1441` |
| GET | `/quran/relationships` | HTTP adapter | `/api/v1/reader/quran/relationships` | `routes/search.js:1444` |
| GET | `/quran/introductions/:alias` | HTTP adapter | `/api/v1/reader/quran/introductions/:alias` | `routes/search.js:1447` |
| GET | `/quran/corpus-chapter/:surah` | HTTP adapter | `/api/v1/reader/quran/corpus-chapter/:surah` | `routes/search.js:1453` |
| GET | `/quran/study-index` | HTTP adapter | `/api/v1/reader/quran/study-index` | `routes/search.js:1461` |
| GET | `/quran/text/:script/:part` | HTTP adapter | `/api/v1/reader/quran/text/:script/:part` | `routes/search.js:1466` |
| GET | `/quran/script/:script` | HTTP adapter | `/api/v1/reader/quran/script/:script` | `routes/search.js:1475` |
| GET | `/quran/corpus/:surah/:sectionNum` | HTTP adapter | `/api/v1/reader/quran/corpus/:surah/:sectionNum` | `routes/search.js:1489` |
| GET | `/quran-corpus/:surah/:sectionNum` | HTTP adapter | `/api/v1/reader/quran/corpus/:surah/:sectionNum` | `routes/search.js:1489` |
| GET | `/:bookAlias::num` | SolidStart, same URL | `/api/v1/pages/:bookAlias::num` | `routes/search.js:1741` |
| GET | `/:bookAlias/random` | SolidStart, same URL | `/api/v1/pages/:bookAlias/random` | `routes/search.js:2494` |
| GET | `/:bookAlias.:format(json\|epub)` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:2567` |
| GET | `/quran/:translationAlias.:format(json\|epub)` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:2569` |
| GET | `/quran` | SolidStart, same URL | `/api/v1/pages/quran` | `routes/search.js:2571` |
| GET | `/quran/navigation` | HTTP adapter | `/api/v1/reader/quran/navigation` | `routes/search.js:2600` |
| GET | `/quran/navigate` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:2601` |
| GET | `/quran/review` | SolidStart, same URL | `/api/v1/pages/quran/review` | `routes/search.js:2603` |
| GET | `/quran/memorization-pages` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:2630` |
| GET | `/quran/progress` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:2634` |
| GET | `/quran/mushaf-templates.js` | HTTP handler | Preserve protocol, redirect, or status | `routes/search.js:2641` |
| GET | `/quran/page-outlines/:surah` | HTTP adapter | `/api/v1/reader/quran/page-outlines/:surah` | `routes/search.js:2651` |
| GET | `/quran/page` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3014` |
| GET | `/quran/page/:page` | SolidStart, same URL | `/api/v1/pages/quran/page/:page` | `routes/search.js:3034` |
| GET | `/quran/page-data/:page` | HTTP adapter | `/api/v1/reader/quran/page-data/:page` | `routes/search.js:3035` |
| GET | `/quran/page-batch/:pages` | HTTP adapter | `/api/v1/reader/quran/page-batch/:pages` | `routes/search.js:3041` |
| GET | `/:bookAlias` | SolidStart, same URL | `/api/v1/pages/:bookAlias` | `routes/search.js:3123` |
| GET | `/quran/juz/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3272` |
| GET | `/quran/manzil/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3298` |
| GET | `/quran/:commentaryAlias` | SolidStart, same URL | `/api/v1/pages/quran/:commentaryAlias` | `routes/search.js:3319` |
| GET | `/:bookAlias/introduction` | SolidStart, same URL | `/api/v1/pages/:bookAlias/introduction` | `routes/search.js:3458` |
| GET | `/:bookAlias/:chapterNum` | SolidStart, same URL | `/api/v1/pages/:bookAlias/:chapterNum` | `routes/search.js:3492` |
| GET | `/quran/:translationAlias/introduction` | SolidStart, same URL | `/api/v1/pages/quran/:translationAlias/introduction` | `routes/search.js:3663` |
| GET | `/quran/:translationAlias/juz/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3687` |
| GET | `/quran/:translationAlias/manzil/:number` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3716` |
| GET | `/quran/:translationAlias/quran::surah::ayah1-:ayah2` | SolidStart, same URL | `/api/v1/pages/quran/:translationAlias/quran::surah::ayah1-:ayah2` | `routes/search.js:3758` |
| GET | `/quran/:translationAlias/quran::surah::ayah1` | SolidStart, same URL | `/api/v1/pages/quran/:translationAlias/quran::surah::ayah1` | `routes/search.js:3759` |
| GET | `/quran/:translationAlias/:chapterNum/:sectionNum/:subsectionNum` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3761` |
| GET | `/quran/:translationAlias/:chapterNum/:sectionNum` | SolidStart, same URL | `/api/v1/pages/quran/:translationAlias/:chapterNum/:sectionNum` | `routes/search.js:3782` |
| GET | `/quran/:translationAlias/:chapterNum` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:3800` |
| GET | `/:bookAlias/:chapterNum/:sectionNum` | SolidStart, same URL | `/api/v1/pages/:bookAlias/:chapterNum/:sectionNum` | `routes/search.js:3836` |
| GET | `/:bookAlias/:chapterNum/:sectionNum/:subsectionNum` | HTTP redirect | Resolve legacy Location, query and status | `routes/search.js:4135` |
