# Master Migration & Architecture Specification: IslamDB (formerly HadithDB)
**Transition:** Node.js + Express + EJS (with Server-Side HTML Caching) + MySQL + Elasticsearch  
**Target:** API-First Node/Express + MySQL + Meilisearch/Orama + SolidJS (SolidStart Hybrid SSR/SPA) + Dexie.js

Refactor and migrate the existing `hadithdb` repository into **IslamDB**—a high-speed, API-first, local-first Islamic texts and study platform inspired by `app.turath.io`, spanning **hundreds of thousands of pages**.

---

## 1. Non-Negotiable Constraints & Scale Requirements
1. **Project Rebrand (`IslamDB`):** Update application naming, branding, metadata, and package/module titles to **IslamDB** while preserving all underlying data integrity.
2. **Strict Backward-Compatible URLs:** Every existing public URL route from the legacy `hadithdb` Express/EJS app **must continue to resolve identically** without breaking bookmarks, deep links, or search engine indexing (no broken 404s; preserve existing slug/ID structures or handle legacy patterns seamlessly).
3. **Scale (Hundreds of Thousands of Pages):** Do NOT attempt to pre-build or load the entire corpus into client memory at once. Use **on-demand chunked JSON payloads**, **database/edge JSON caching**, and **bounded IndexedDB (Dexie.js) LRU caching** on the client.
4. **Retain MySQL:** Keep MySQL as the canonical source of truth for all classical texts, metadata, user accounts, community posts, and study data.
5. **Replace Server-Side EJS HTML Caching:** Replace legacy full-page HTML disk/memory caches with **versioned JSON API responses** (`ETag` + `Cache-Control` + Redis/in-memory or CDN edge caching for immutable classical text payloads) paired with client-side **Dexie.js** caching.
6. **Replace Elasticsearch:** Migrate search to **Meilisearch** (recommended for 500k+ Arabic/English documents) or **Orama**, abstracted behind `server/features/search/searchService.ts`, with full Arabic morphological/diacritic normalization.

---

## 2. Target Tech Stack
- **Front-End UI & Hybrid Meta-Framework:** **SolidJS** + **SolidStart** (TypeScript + Bootstrap 5.3.9) using fine-grained signals (`createSignal`, `createResource`, `createMemo`) for surgical DOM updates with zero Virtual DOM overhead, plus SSR on initial page loads for SEO and instant SPA navigation afterward.
- **Primary Database (Retained):** **MySQL** (existing schema for Quran, Tafsir, Translations, Hadith, Sharh, Introductions, Mudhakkir, Notebook, and Community).
- **Backend API:** **Node.js + Express** serving stateless JSON endpoints (`/api/v1/...`), CORS-enabled, with HTTP caching headers (`ETag`, `Cache-Control`).
- **Search Engine:** **Meilisearch** (`meilisearch` SDK) or pure-Node **Orama** (`@orama/orama`), replacing `@elastic/elasticsearch`.
- **Client-Side Local Storage & Offline PWA:** **Dexie.js** (`dexie`) wrapping browser IndexedDB + `vite-plugin-pwa`.

---

## 3. Core Platform Modules & Features to Preserve and Enhance

Ensure the `/api/v1` layer and SolidJS front-end fully support all core domains of **IslamDB**:

### A. Classical Corpus & Hierarchical Book Browsing
Unified, keyboard-navigable browsing across all text types, preserving hierarchical introductions at every level:
1. **Quran:** Surah/Ayah navigation, Mushaf page views, Tajweed/tashkeel toggles, and ayah-by-ayah audio/study anchors.
2. **Tafsir Books:** Linked directly to Surahs and Ayahs for side-by-side or synchronized verse commentary.
3. **Quran Translation Books:** Multi-translation comparison and parallel view alongside the Arabic Quran text.
4. **Hadith Books:** Full collections with Isnad (chain) and Matn (text) structure, authenticity gradings, narrator links, and reference numbering.
5. **Hadith Sharh (Commentary) Books:** Linked directly to parent Hadith records so users can read classical commentaries alongside the primary hadith.
6. **Multi-Level Introductions:** Every **Book** (`book_intro`), **Chapter** (`chapter_intro`), and **Section** (`section_intro`) must render its introductory text/muqaddimah cleanly at the top of its respective view and remain searchable.

### B. Study, Memorization & Knowledge Tools
1. **Mudhakkir (Quran Memorizer):**
   - Spaced-repetition / active-recall memorization workflow for Surahs, pages, or custom ayah ranges.
   - Interactive word/ayah masking (hide/reveal modes driven by SolidJS signals for zero-lag toggling), mistake tracking, and progress persistence synced to MySQL (for logged-in users) and Dexie.js (for instant offline responsiveness).
2. **Obsidian-Like Study Notebook:**
   - Personal markdown-based note-taking workspace integrated directly into the reader.
   - Support for **bi-directional links / wiki-links (`[[...]]`)**, backlinks panel, tags, and **direct canonical citations** (embedding or linking a specific Ayah, Hadith, Tafsir, or Sharh passage directly into a note).
   - Local-first editing in Dexie.js with background sync to MySQL.
3. **Substack-Like Community Publishing Site:**
   - Long-form articles, study reflections, and scholarly posts published by community authors.
   - Author profiles, subscriptions/feeds, threaded comments/discussions, and rich embeds of Quran/Hadith citations from the core database.

---

## 4. Architecture & Performance Strategy

### A. Backend API & Replacing Server-Side HTML Cache (`server/`)
- **Hybrid SSR + SPA for SEO & Speed:**
  - Use **SolidStart** (Node preset) on public corpus and community routes so search engines and social previews receive full semantic HTML/OpenGraph metadata on initial load, while subsequent clicks transition instantaneously on the client without full page reloads.
- **Replacing EJS HTML Cache with Tiered JSON Caching:**
  - Immutable classical texts (Quran, Tafsir, Translations, Hadith, Sharh, Intros) must be served via `/api/v1/...` with aggressive HTTP caching (`Cache-Control: public, max-age=86400, stale-while-revalidate=604800` + `ETag`) and optional server-side Redis/file JSON cache—eliminating expensive EJS HTML rendering on the server.
  - Dynamic user state (Mudhakkir progress, Notebook notes, Community feeds/comments) bypasses static caches and uses authenticated REST endpoints.

### B. Client-Side Local-First Cache & Prefetching (`client/`)
- **Dexie.js (IndexedDB) + SolidJS `createResource`:**
  - Wrap SolidJS data resources (`createResource`) around a Dexie.js cache-first layer so cached chapters, surahs, hadiths, tafsir/sharh segments, and user notes render synchronously.
  - Enforce an **LRU eviction cap** (e.g., max 5,000 cached items) so hundreds of thousands of server pages never bloat client storage.
- **Predictive Prefetching:**
  - When viewing any page/chapter/hadith, silently prefetch `current + 1` and `current - 1` (plus linked Tafsir/Sharh summaries) into Dexie during browser idle time (`requestIdleCallback`) for **0ms page turns**.

### C. Search Architecture (`server/features/search/searchService.ts`)
- Index across all corpora (**Quran, Tafsir, Translations, Hadith, Sharh, Intros, and Public Community Articles**) with corpus-type facets so users can search globally or filter to a specific book/category.
- Strip Arabic diacritics (tashkeel) and normalize characters (`أ إ آ -> ا`, `ى -> ي`, `ة -> ه`) into a `normalized_text` field while returning highlighted `<mark>` snippets of the original vocalized text.

---

## 5. Phased Migration Execution Plan

Inspect the repository first and execute step-by-step, pausing after each phase for review:

1. **Phase 1: Route & Schema Audit (Zero-Breakage Mapping)**
   - Scan all existing Express routes, URL patterns, server-side HTML cache middleware, and MySQL tables.
   - Produce a **URL Compatibility Matrix** mapping every legacy `hadithdb` EJS URL (Quran, Tafsir, Translations, Hadith, Sharh, Intros, Mudhakkir, Community, Notebook) to its new SolidStart route and `/api/v1/...` data endpoint.
2. **Phase 2: API Layer & Search Migration**
   - Extract data-fetching logic from EJS controllers into clean JSON services (`server/features/...`) backed by the existing MySQL pool.
   - Replace the old server-side HTML caching middleware with JSON/ETag caching headers.
   - Replace Elasticsearch with `searchService.ts` + a batch MySQL sync script (`scripts/sync-search.ts`) handling hundreds of thousands of records cleanly in chunks.
3. **Phase 3: SolidJS / SolidStart Reader & Study Modules**
   - Build the unified RTL/LTR corpus reader (Quran, Tafsir, Translations, Hadith, Sharh + Book/Chapter/Section intros) powered by SolidJS signals, `createResource`, Dexie.js caching, and background prefetching.
   - Migrate **Mudhakkir** (memorizer), the **Obsidian-like Notebook** (with `[[wiki-links]]` and corpus embeds), and the **Substack-like Community** module to the new SolidJS front-end.
4. **Phase 4: Cutover & Legacy Cleanup**
   - Verify automated URL parity tests against the legacy route list, decommission `views/*.ejs` and the old HTML cache directory, and remove Elasticsearch dependencies.
