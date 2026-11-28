# IslamDB migration review — Phase 1

**Review decision:** approve or revise the proposed public URL and JSON contracts before implementing the API. IslamDB is a separate project. The baseline is the sibling HadithDB checkout at `f2ba6134f0272de60d35c9e1f05be38a8da560cf` and the MySQL schema available to that checkout on 2026-11-27.

- [URL compatibility matrix](URL-COMPATIBILITY.md) — mounted methods, path patterns, source registrations, planned page owners and proposed JSON resources.
- [MySQL schema inventory](MYSQL-SCHEMA.md) — 120 tables and five views, with column types, index columns and declared foreign keys. The inventory includes historical repair tables because they exist in the configured schema. They should be excluded from the search sync.

## Routing decisions

Use the legacy pathname as the public SolidStart URL. Resolve compound references in a shared server-side dispatcher before matching a generic book or chapter. Reserve static paths such as `/books`, `/sharh`, `/community`, `/quran/page` and `/api/v1` first. In the matrix, `/:bookAlias::num` means a **literal colon** between the book alias and reference, as in `/bukhari:1`. A path pattern describes a family of records. The resolver must validate the book type, actual identifier, visibility and range before rendering.

| URL or behavior to exercise | What determines the response |
|---|---|
| `/?q=…`, `/quran?q=…`, `/` on the Quran host | The root renders search or the home page. The Quran host redirects its root to the Quran area. Keep filters, pagination and valid reference redirects. |
| `/quran:2:255`, `/passage:2:255-257`, `/quran/2/1` | Single ayah, ayah range and numbered Study section, respectively. Preserve heading-to-ayah mapping, script, translation preference, and document versus data requests. |
| `/quran/page`, `/quran/page/1?memorize`, `/quran/review?start` | The first request uses a saved page and redirects. The second combines public page text with a memorization mode. The third starts a private review. |
| `/quran/tafsir/{slug}/quran:2:255`, `/quran/{translation}/quran:2:255` | Resolve the selected book and its recorded passage bounds. Translation comparison also has its own `/quran/translations/quran:2:255` representation. |
| `/{book}/introduction`, `/{book}/{chapter}/{section}` | Resolve front matter and level-specific introductions against the owning TOC row. Keep decimal heading numbers, bilingual text, navigable subsections and existing redirects. |
| `/{book}:{number}`, `/sharh/{alias}/{reference}`, `/sharh/{alias}/heading/{id}` | Preserve displayed and underlying hadith identity, virtual ordering, heading commentary, and the parent reference. Sirah and History also dispatch through book routes. |
| `/community/p/{guid}`, `/community/@{handle}/{id}`, `/blog/{title}` | Resolve the stored canonical URL. Preserve redirects for renamed/imported posts, legacy attachments and the distinction between published and editable revisions. |
| `/notebook/shared/{token}`, `/quran/notebook` | Resolve revocable shared-note access separately from the signed-in user's notebook. Retain no-store, noindex and the share page's referrer policy. |

`app.js` handles request decoding, canonical hosts, old blog paths, book aliases and the translation-alias prefix redirect before the broad root router. `routes/search.js` also normalizes encoded references, Arabic digits, heading numbers and query parameters. Preserve the resulting Location, status, applicable query string and fragment. Several URLs render under one set of inputs and redirect under another. In particular, the Quran reader shell checks Sec-Fetch-Dest, translation, reader mode and edit state. Reader SSR must supply the correct canonical and OpenGraph metadata for the selected record.

Keep non-page interfaces at their original URLs. This includes feeds, sitemaps, binary assets, signed federation requests, MCP, auth callbacks, update endpoints, webhooks and old infinite-scroll responses. The helper in `lib/InfiniteScrollApiRoutes.js` rewrites the remainder of `/quran/api` with a leading `/quran` before calling the root search router. Thus `/quran/api/page-data/2` reaches the handler for `/quran/page-data/2`. Explicit API mounts run first. Preserve content type and any HTML fragment expected by an existing caller while the new client consumes typed JSON.

Intentional error responses are part of parity. Requests with a TSV query key get 410 in app middleware. Removed request lists get 410, tag routes get 405, and book downloads pass through authorization before the temporarily unavailable response. Preserve the legacy 400, 404, 410 and 416 distinctions for malformed, missing, gone and out-of-range content. A universal successful reader shell would hide these differences.

## MySQL ownership and search inputs

| Domain | Source and migration consequence |
|---|---|
| Books, Hadith, Sirah and History | Start from `books`, `toc`, `hadiths`, `v_toc` and `v_hadiths`. Keep canonical aliases, bilingual names, numbers and heading ancestry. `hadiths_virtual` and the virtual snapshot retain references into a source book. Use SQL grade and narrator relationships for reader details. |
| Quran, translations and tafsir | `hadiths_commentary` has book, surah, start/end ayah, passage number, multilingual texts and footnotes. Mushaf line/word mappings, corpus scripts and recitation segments have their own tables. Fetch a page or passage at a time. |
| Introductions and Sharh | `toc.intro` and `toc.intro_en` belong to a specific heading. Consult `HadithIntroductionSections` and `CommentaryHeadings` for authored front matter. `hdith_hadith_sharh`, `hdith_toc_sharh`, `sharh_book_mappings` and `hdith_virtual_sharh_links` encode distinct commentary relationships. Index each introduction with its own book, level and canonical reader location. |
| Mudhakkir | `quran_ayah_memorization`, review sessions, session items and review history preserve user state. Reuse the existing scheduling and scoring behavior. Offline retries need stable review identities so one review cannot advance the schedule twice. |
| Notebook | `user_notebook` stores user UID, source key, Markdown, tags and version. Attachment, link-mode, share and Drive mapping tables support additional workflows. The Drive-backed path in `NotebookDrive` needs explicit handling during MySQL sync. Preserve concurrent-edit checks and isolate Dexie records by account. |
| Community | `community_posts` separates editable fields from their public snapshots. Authors, follows, comments, revisions, activity, media and blog mappings have separate tables. Reuse visibility predicates and public identity when indexing. A withdrawn article must also disappear from search. |
| Search | Legacy search reads multiple Elasticsearch indexes. `lib/Search.js` selects hadith, TOC, commentary and Sharh indexes, and `lib/CommunitySearchIndex.js` maintains published articles. Phase 2 should backfill from MySQL by bounded key ranges, preserve original vocalized display fields and store normalized search text separately. |

## HTML cache replacement

| Legacy owner | Phase 2 treatment |
|---|---|
| `routes/books.js`, `routes/search.js`, `routes/tafsir.js`, `routes/translations.js`, `routes/sharh.js` | Replace disk-cached catalog/reader HTML with versioned JSON. A cache key must identify the resource, canonical source, passage or page, language/script, pagination and contract version. Derive the ETag from the selected representation. Use the spec's public TTL only for shareable classical text. |
| `lib/Utils.js` | Legacy HTML uses filesystem entries under the HadithDB cache, gzip variants, reusable fragments, response-time composition and a SQLite invalidation index. The new server should render SSR from data. Keep invalidation dependencies for edited text, headings, virtual references and linked commentary. |
| `lib/BlogPageCache.js`, mounted by blog and Community | The legacy cache checks request identity, public revision, host and article eligibility. Preserve publication checks on every public read. Serve feeds, comments, drafts, token views and personalized data outside the corpus cache. |
| `lib/QuranPublication.js` | Edition manifests and hash-addressed files are already data endpoints. Preserve their exact URLs and response semantics during the reader migration. |
| `routes/update.js`, `lib/QuranCacheInvalidation.js`, `lib/RuntimeRefresh.js` | Editorial writes invalidate related content and refresh worker state. Phase 2 must invalidate affected JSON entries, invalidate or replace changed search documents, and let clients discover a new content version. |

## Verification boundary

The matrix comes from static inspection of Express registrations, mounts, router factories and middleware. The schema inventory comes from read-only information_schema queries. Neither check establishes end-to-end URL parity. At cutover, compare both applications on the same data for status, redirect Location, content type, canonical URL, public record identity, visible text and navigation. Include ordinary document requests, fragment/data requests, anonymous and signed-in variants, retired URLs and private drafts. Check conditional GETs and cross-account offline storage separately. The specification places this runtime verification in Phase 4.
