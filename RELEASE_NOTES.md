# Reader release notes

## Unreleased

### Breadcrumb direction

- Reversed shared breadcrumb chevrons so they point from parent to child on pages, beneath hadiths, in search results and in shared hadith references. Link order and spacing are unchanged. Visually checked the Abu Dawud page and hadith trails in Chrome and passed all three bilingual breadcrumb tests.

### Canonical surah names

- Updated 63 English Tafsir headings to match the Quran’s primary names, including “66. Surat al-Tahrim”. Verified all 114 names against the production Quran contents and confirmed all 1,195 linked search documents were current after reindexing.

### Mixed collection compatibility

- Old Misc report and commentary links now use each collection’s registered prefixes in `books.properties.legacyMiscPrefixes`. A collection can continue to supply topics for a linked source through `canonicalIndexSourceId` after it gains physical reports. Verified physical and linked redirects, missing and ambiguous prefixes, and mixed collection indexing with regression tests and rolled-back database checks.

### Al-Mukhtarah classification

- Added Al-Mukhtarah to Sihah while retaining Masanid and Compilations. Verified all three memberships in production and confirmed the live hadith catalog and library shelf list eight Sihah books.

### English headings across collections

- Standardized “Abdullah” and “Ubaydullah” in 907 contents headings and 13 individual entry titles across 14 more books. Verified the canonical contents mappings, reader snapshot and search documents, and checked Ahmad, al-Bazzar, Ahmad Topical and YQ Sirah in Chrome.

### Al-Mukhtarah section headings

- Standardized “Abdullah” and “Ubaydullah” in 357 English headings. Checked all 938 contents rows and the virtual reader snapshot for remaining spaced forms and verified chapters 5 and 125 and section 2.36 in Chrome.
- Filled 712 missing English headings with narrator names and translations, using non-diacritic ALA-LC spelling and “b.” and “bt.” for lineage. Normalized suffixed ؓ forms in headings and the collection’s own reports and notes. Verified all 742 titles before reorganization and checked sample headings in Chrome.
- Reorganized Al-Mukhtarah into 127 narrator chapters with transmitter sections and subsections. Printed volume references remain in footnotes. Old chapter and section URLs now use the new numbering. Checked all 127 chapter titles in Chrome, sampled single-report and nested pages, verified all 5,394 report numbers, source IDs, ordering and export assignments, and checked the reader snapshot and search index.

### Al-Mukhtarah honorifics

- Standardized Arabic honorifics in Al-Mukhtarah’s own text, notes, citations, introduction and 304 headings. Kept greetings, extended prayers and page markers intact. Checked the saved fields, refreshed reader caches and search, verified all 5,394 export entries and checked the live reader at numbers 1 and 10.

### Al-Mukhtarah citation review

- Rechecked 185 flagged placements. Changed 77 links covering 63 reports to cited sources after comparing Arabic wording and transmission routes. Kept 34 internal continuations with their principal reports and converted all 36 unresolved placements to physical entries with their own chains and printed references. Numbers 3269, 4446 and 4991 preserve the chain-switch marker and identify the following matn in a note. Verified numbering, chapter order and source text against the pre-conversion records. Verified the export, reader snapshot and live examples including Mukhtarah 54, 421 and 5158. Rebuilt the local indexing service and verified all 5,394 search entries, including the mixed-book markers, references and notes on all 3,699 remaining links.

### Mujtaba commentaries

- Corrected 16 misplaced Mujtaba commentaries, including three Riyad entries, two Hisn references, the Adhkar 63 note and a Mirqat numbering shift. Mujtaba 1 and 303 now show the matching explanations. Archived redundant placements with their original IDs and links. Verified the public pages, native and virtual references, and Arabic text against the retained copies.

### Hadith editing

- In edit mode, the Scholarly Grades section menu now offers Legacy grade and Legacy grader even when there are no grade rows. Verified both editors in Chrome at mobile and desktop widths, including an empty grade list. Saving a legacy grade or grader now updates the primary grade shown to readers in the same transaction. Verified with temporary MySQL tables reproducing Suyuti 4a, including a missing row, preserved comments and secondary grades, invalid choices and duplicate protection. Server type checking passed.

### Reader performance

- Collections such as Suyuti skip the full hadith commentary lookup when all links belong to virtual books. Heading commentary remains available. Verified the indexed check against production Suyuti and Bukhari data (193 ms and 57 ms respectively) and ran 16 reader cache and commentary citation tests.
- Operators can apply `docs/nginx-reader-crawl.patch` to share the existing crawler limit across two rotating networks for the observed Linux Chrome signature. Verified the patch applies to a local copy of the production configuration. Live Nginx validation is pending.

### Chapter expansion

- Hadith and history contents now open one level at a time. Sections with subsections use the same chevron as chapters. Closing a chapter resets its sections. Verified visually in Chrome on Suyuti C2 and with Playwright checks for nested expansion and filtered navigation in History and Bukhari.

### Suyuti’s Jam al-Jawami

- Abbreviated “ibn” to “b.” and “bint” to “bt.” in 543 English contents headings. Compared all 841 headings with their originals, verified Arabic titles were unchanged, and checked both abbreviations live and all three affected search entries.
- Sayings and Actions now appear as chapters with the existing headings nested beneath them. The introduction and addendum remain separate. Heading URLs changed, while report references stayed the same. Verified all 45,909 report assignments and chapter positions, checked both live openings (1a and 1-1b), and confirmed search coverage and the three updated introduction links.

### Hadith footnote and page markers

- Removed 15,910 bracketed numeric markers from Arabic and English hadith chains and bodies, plus nine Arabic page numbers in Suyuti. Preserved bracketed wording, Surah Sad citations and report numbers. Verified all 8,885 changed production records against the planned text, checked Arabic search fields and queued reader and search refreshes.

### Preserve cached reader pages during bulk text updates

- Both hadith translation commands and the surah introduction importer now mark text-only batches. The index worker refreshes dependent reader pages and search results without clearing the entire reader cache before and after each batch. Structural and unmarked jobs keep their existing behavior. Verified with 30 cache tests, TypeScript checks and a simulated 1,001-record import with virtual references.

### Arabic vowel marks in book introductions

- Added tashkīl to 28 hadith, commentary and tafsir introduction entries, including the brief Shamail notice. Al-Adab al-Mufrad and Mishkat already had vocalization. Compared all 30 production entries with the saved originals to verify that only vowel marks were added and English stayed unchanged. All 30 reader entries and search documents matched the saved Arabic. The vocalization is machine-assisted, with selected manual corrections and some uncertain vowels left open.

### Al-Suyuti’s introduction to Jam‘ al-Jawami‘

- Readers can read the Arabic introduction and English translation with the source symbols emphasized and four linked manuscript notes. Verified both texts against the saved record and reader output, checked all 25 symbols and four notes per language, and confirmed the live article returns HTTP 200. Verified that all 20 English title occurrences render in ordinary italics and only the closing prophetic quotation receives speech styling in each language.

### Replaced shared English matns with direct translations and linked their source reports

3,259 hadith carried an English matn copied from another collection and ending with a note such as “(Using translation from Bukhārī 5886)”. They were retranslated from their own Arabic text in Suyuti (1,072), Musnad Ahmad (868), al-Sunan al-Kubra Nasai (647), Sahih Ibn Hibban (309), Mujam Kabir Tabarani (180), Mustadrak al-Hakim (101), Sunan al-Darimi (71) and al-Zuhd Ahmad (11). The new bodies are marked as machine translation and the note is gone.

Each report named in that note is now linked as a similar hadith to the report that used its translation: 2,916 pairs were added to `hadiths_sim` with source `using-translation`, and 335 pairs that already existed were left alone. Seven references that exist only as split reports (such as Tirmidhi 1554a/1554b) were linked to both parts, one markdown-mangled Abu Dawud 1518 reference was resolved, and three unusable references (two Qur'an verses and one collection name without a report number) were skipped. Competing similarity candidates for the new pairs were removed and the reader content cache was refreshed for similar-hadith pages.

Verified no report still contains the note, the new English text has no Arabic script, AI markers or dropped honorifics, the live similar list for Ahmad 3458 opens with the referenced Bukhari 5886, and content-index jobs were queued for the retranslated reports.

### Missing English hadith translations and translation CLI

Filled the missing English matns and source footnotes across every hadith collection.

Sunan al-Daraqutni, Musannaf Ibn Abi Shaybah and ten smaller collections received 37,719 English matns, including all 34,066 reports of Musannaf Ibn Abi Shaybah plus Daraqutni (3,279), Miscellaneous (161), Mujam Kabir Tabarani (109), Sahih Ibn Hibban (40), al-Sunan al-Kubra Nasai (29), Mustadrak al-Hakim (17), Musnad Ahmad (8), al-Zuhd Ahmad (5), Musannaf Abd al-Razzaq (2), Musnad al-Bazzar (2) and Sunan al-Darimi (1).

Jam al-Jawami (Suyuti) followed, adding 44,460 English matns and 45,362 English source footnotes. Before translating, 318 malformed Suyuti records were repaired so the matn holds only the hadith and the footnote holds its source references, with the Arabic preserved character for character. Suyuti's book codes, bare or bracketed, are expanded into collection names in the new footnotes using the published legend; for example `خ في تاريخه هـ، ك، طب` reads “Bukhari in his al-Tarikh, Ibn Majah, al-Hakim, Tabarani”. A further 854 machine footnotes that repeated an expanded collection name in brackets were tidied, and 13 records with leftover Arabic or a chat preamble were retranslated.

Existing translations were left untouched, only empty English values were written, new English is marked as machine translation, and Arabic source text, chains, footnotes and headings were preserved. The batched translator used DeepSeek, fell back to OpenAI while the DeepSeek balance was empty, then resumed DeepSeek after top-up to finish both Sunan al-Daraqutni and Suyuti.

The reusable hadith translation utilities now live in this project as `scripts/translate-hadiths.mjs` (batched by count and character length, resumable, concurrent, `--footnotes` for source footnotes, `--body-en-contains` for rows holding a given English fragment, `--ids`/`--overwrite` for targeted fixes), `scripts/translate-hadith.mjs` (single record) and `scripts/bulk-translations.mjs`, with `npm run translate:hadiths` and `npm run translate:hadith` aliases. They skip already-translated rows, avoid overwriting concurrent edits, stop cleanly on billing or auth errors and queue chunked content-index jobs for affected records and virtual placements.

Verified every collection now has English for all reports with an Arabic body, and Suyuti also has an English footnote for every Arabic footnote (zero missing). Across Suyuti's English fields there are no Arabic-script leftovers, no AI markers and no dropped ﷺ or ؓ honorifics; spot-checked live reader pages 1a, 2a, 3a, 51a and 140a show both English fields, and content-index jobs were queued for all translated and repaired records.

### Most specific heading first in breadcrumbs

English and Arabic breadcrumbs now start at the closest heading and use chevrons up to the book. Hadith cards keep the original and canonical trails separate when expanded and avoid repeating matching leaf titles in the preview. Hadith search results include the source heading’s parents, with links to the matching physical or virtual collection. Page breadcrumbs, introductions, Help, and shared reading references follow the same order. “Also found in” includes the linked collection’s subsection. A missing source title falls back to the numbered heading in the reader’s language.

Inspected both languages in Chrome on desktop and mobile, including Abu Dawud 672, Bukhari and Mishkat results, Quran Study, tafsir and Help. Eleven browser checks passed for link destinations, four-level trails, introductions, History, Quran translations and search. A follow-up run passed six browser checks, including the English and Arabic links from Bukhari 6675 to Mishkat 50 and the direct Mishkat page. The server suite passed with 315 tests and seven skips.

### Four-level canonical hadith contents

The bilingual canonical contents now support up to four levels. An indented arrow marks fourth-level topics such as Straightening the rows. Parent pages keep reports grouped by topic. The database crosswalk covers 52,254 source headings in 33 physical and virtual collections, with 558 topics including 82 fourth-level categories. The second review reassigned 2,174 headings across 30 collections. Witr now has separate topics for timing, rak‘ah counts and recitation. Chapters on custody, divorce and nursing no longer appear under wedding feasts in al-Matalib. Native headings and original references remain intact. The Index JSON and EPUB exports retain the fourth level.

Numeric links now resolve all four levels in the Index and under `/<book>/canonical/`. Physical and virtual books also accept `/<book>/h1/h2/h3/h4` directly. Shorter bare links keep their native meanings. Numeric links lead to the stable topic address and preserve reader options and anchors. Copied canonical links also accept a trailing slash or encoded spaces. Browser copies of canonical pages and outlines refresh when the TOC revision changes. Virtual outlines now look up the physical report only when they need its topic as a fallback.

Checked numeric redirects, four-level breadcrumbs, original section links and pagination over local HTTP using live reports and database assignments for Bukhari, Mishkat and the Index. Tested browser cache keys, copied links and virtual fallback behavior. Checked 6,170 populated numeric paths against live membership and the database mappings across 32 visible collections, including 912 fourth-level paths in 29 books. Tested the Index, missing topics, hidden books and native path handling. Verified all 52,254 assignments against live source headings, checked that every topic has entries and tested that each heading has one destination across collections. Tested physical and virtual assignments, hierarchy depth, Index membership and both download formats. Inspected the outline and tested collapse in Chrome at 390 and 1000 pixels.

The reader, search and Index downloads now use MySQL for canonical topics, numbering, source collections and heading assignments. Editors can change the hierarchy without rebuilding the application. The API checks the revision every 15 seconds and refreshes the derived paths, search titles and cache keys together. The audit flags unregistered books, empty sources and topics with no assigned headings anywhere in their branch. It exports JSON backups and bilingual CSV crosswalks. JSON is only used for bootstrap, preview and regression tests.

Compared the MySQL export with the reviewed snapshot, checked all 6,724 populated paths including the Index and verified that Abu Dawud 672 appears under Straightening the rows. Tested transactional revision changes, rollback, cache refresh and rejection of a malformed hierarchy. The four-level data is staged in separate production tables. The running production reader retains its previous tables. Coordinate the application release with the scoped Meilisearch update. Scoped reindexing checks previously indexed headings as well as current mappings so removed assignments cannot leave stale search categories. Tested pagination and incomplete scans. The dry run identified 14,273 heading documents to refresh and zero deletions. Verified canonical coverage for 175,593 physical reports and 34,270 virtual placements across the 32 visible collections.

### Single divider below book breadcrumbs

Book introductions and sections reached by scrolling now keep one full-width divider below the breadcrumbs. Chapter openings retain their existing inset divider. Verified in Chrome at 390 and 1280 pixels with Abu Dawud’s introduction and Chapter 2, Sections 101–102. The new Playwright regression test passed.

### First hadith page after startup

The first reader request reads existing bilingual labels without waiting for a table-creation lock. A missing table still initializes automatically. Verified a cold Mishkat page over local HTTP and tested existing, missing and inaccessible tables.

### Arabic honorific notation

Arabic honorifics in the reader and Arabic quotations in translations now use ﷺ, ؓ, ؒ, ؑ, ﷻ and ﷿. The cleanup distinguishes honorifics from greetings, quoted instructions and extended prayers. The two Adam topic records remain distinct as آدم and آدم (ؑ).

Checked saved text and derived search fields, verified all 34,270 compilation entries against their source notes and links, and confirmed the teaching examples on [Al-Adhkar 535](/adhkar:535) live. Both search verification passes and the separate check of 506 Qiraat documents found no differences from the database.

### Chapter and section heading actions

- Reading and commentary icons now sit on their own row below the heading, leaving the full title width available. Visually checked Abu Dawud in Chrome at 390px and 1440px. Playwright passed at both widths for row placement, icon alignment and introduction icon sizing.

### Arabic spacing before الله

Names and possessive phrases such as عبد الله, عبيد الله and رسول الله now use a space before الله across the corrected production entries. Vowel marks and attached particles such as بالله and والله are unchanged.

Verified the saved text against the original values for 578 rows, checked linked hadith references and confirmed the corrected narrator lookup keys. All 305 compilation notes matched their reader snapshots, and all 867 search documents checked matched the database.

### Find canonical hadith titles

Regular search, Headings only and autocomplete now include English and Arabic canonical titles, including parent topics. A selected collection links to its own canonical chapter. Broader searches use the combined Index so each topic appears once alongside the original source results.

Verified both languages and search modes in Chrome and through the API. Opened Bukhari’s “Faith and the unseen” chapter from the results and checked combined Index matches, Sirah exclusion, suggestions and pagination across the transition to original results.

### Search references and bilingual spacing

History and Sirah results use a short section link when its wording repeats the title. Matches in visible references, source labels, author names and translator credits now receive highlighting. When one bilingual heading runs about two lines longer, each excerpt starts below its own heading.

Repeated 135 searches across 27 groups in Chrome at 390 and 1400 pixels. Checked 757 cards at each width, including 26 compact section links. No horizontal overflow was detected. Playwright covered navigation targets, highlights and uneven headings.

### Quran search order and dictionary startup

Quran searches show up to three leading ayat before the first dictionary entry. Dictionary search loads glossary meanings in one database read per refresh. Verified the ordering in five Quran searches and tested pagination, glossary matches and the read count. A fresh local API process returned the first search in 4.6 seconds and the next in 0.22 seconds.

### Community post bylines

Posts show the author’s name above the handle and date, with Follow on the right. Posts and articles share the same author controls. Visually checked the announcement in Chrome at 320, 420 and 1440 pixels and ran the client type check.

### Community links to the Notebook sampler

The public Notebook sampler stays clickable in the Community feed and on individual posts. Private Notebook and Google Drive links still appear as plain text. Verified both renderings with the published announcement in Chrome using local server output and added regression tests for public and private links.

### Search headings within selected sources

Choose **Headings only** below the categories in the search dialog or results filters to search English and Arabic chapter and section titles within selected categories, groups or books. Sharh matches use the heading being explained. Blog and Community match published article titles. Suggestions, shareable links and subsequent pages retain the selection. The reader queries the source outlines directly, including headings without a canonical mapping.

Verified on the local reader with Chrome at desktop and phone widths. Checked Arabic and English heading matches, book and category restrictions, autocomplete and pagination against the search API.

### Consistent reading sizes across search results

Search excerpts and source previews now follow the hadith detail page’s English and Arabic text sizes. Quran verses use Hafs at 116% of the regular Arabic size. Side-by-side results align references and titles, with first lines aligned for similar-height headings, while phone results stay stacked. Headings, introductions, shuruh, History & Sirah, catalog and dictionary entries, and community articles share consistent title spacing. Arabic search titles now use 110% of the Arabic body size, while English titles retain the reader’s 136% scale. Heading-only matches show “Heading” and skip empty body space. Section links use the same blue footer styling, and hadith classification and grading appear in bold.

Verified in Chrome at desktop and phone widths at 100% and 125% passage size using Bukhari 6689, tafsir, translation, Sirah and blog results. Checked headings, introductions, shuruh, Ayah Study, Quran verses, community posts, catalog and dictionary results at desktop and phone widths. Playwright coverage includes mixed titles and padding, full-width excerpts, bilingual footer sizes, grading weight and proportional verse scaling.

### Clearer Hadith and Quran share images

English lines now use 1.34× spacing, including inline Quran translations. Titles, narrator lines, translator credits and subdued source details scale with the card. Arabic line spacing and paragraph margins stay unchanged. The modal has more consistent labels, percentages and spacing, and Quran downloads wait for the surah artwork before fitting the text.

Verified in Chrome on desktop and mobile using Bukhari 2 and Quran 2:255 previews and PNG downloads. Playwright checks measured rendered line spacing and covered editing, sizing, language changes and portrait and square exports.

### Keep Markdown slash commands active while editing

Moving the cursor inside a slash command or its arguments keeps the popup open. Leaving hides it and returning restores it. Esc dismisses the command so subsequent prose stays out of search. Verified in Chrome and Playwright with mouse and keyboard movement, inline edits, command completion and Esc.

### Align Shurūḥ icons with reading actions

The Shurūḥ book icon now matches the bookmark and note icons in size and sits level with them beside headings. Book titles, introduction articles and introduction toolbars use the same icon size. Counts stay smaller and empty counts remain muted. Verified in Chrome on desktop and mobile and with five Playwright checks for sizing, alignment, disabled counts and opening commentary.

### Match reader headings and book contents to chapter typography

Hadith detail sections, report titles, Shurūḥ, History and Sirah now share the English and Arabic chapter heading styles. Book contents use more compact chapter rows, and introduction titles sit closer to the preceding heading, including in Quran and Tafsir. Verified in Chrome at 390px and 1280px across eight pages, checking wrapping, spacing and horizontal overflow.

### Follow links while editing Markdown

Click links, note titles, headings, tags and Quran or hadith references directly in the live editor. Move inside a link with the arrow keys to edit it while other links remain clickable. The editor tips and Notebook help explain the change. Verified visually in Chrome and with six Playwright checks covering navigation, table links, caret placement, tags and reference expansion. TypeScript checks passed.

### Match standalone introductions to book browsing

Introduction article titles and internal section headings now use the same English and Arabic typography as chapter headings. The body shares the compact sizing of inline introductions and follows reader zoom. Verified visually on the Abu Dawud introduction in Chrome at desktop and mobile widths and with Playwright checks at 100% and 125% zoom.

### Compact book headings and collapsible introductions

Book pages place bilingual breadcrumbs above smaller chapter titles and enlarge the Arabic trail. Blue section and subsection headings now match chapter sizing, weight and line spacing in each language across book types. Shurūḥ uses a book icon and count. Inline introductions open by default with smaller text. Each Show or Hide button identifies the chapter, section or subsection intro it controls. Language toggles sit above the bar and remain available alongside commentary when the intro is closed. Verified in Chrome on desktop and mobile with Riyad, Bukhari, History and Ibn Hisham, nine focused Playwright tests covering heading typography, zoom, keyboard toggling and commentary, and the client TypeScript check.

### Preserve unrelated reader pages during introduction and explanation revisions

Revising existing text now keeps unrelated introduction and explanation navigation cached on the server and in the editor’s browser. Body revisions also leave Quran subdivisions alone. Empty records retain the broader navigation refresh because adding text can create a destination. Verified the editor POST job settings for Arabic, English and blank records, SQLite eviction for Shuab and Riyad, inline saves, organizer saves and both TypeScript checks. The live Riyad page recovered before deployment.

### Keep long introduction revisions connected

Long reader body revisions now send JSON whitespace every 20 seconds while the save runs, so the gateway can wait for the final result. If an editor action receives an unreadable response, the editor advises checking the record before retrying. Verified the timeout and subsequent save for Shuab heading 169916 against production logs and timestamps. Local HTTP tests cover repeated writes, successful completion, fast and delayed conflicts, and an HTML 504. Reader cache tests and both TypeScript checks passed.

### Flag Quran words and ayah numbers for memorization

Use the flag in a word’s translation tooltip or choose Flag ayah from the ayah menu. Each yellow highlight can be removed independently. Practice and Mudhakkir reviews keep the highlights visible while concealing the words. Reviews also show flags in the previous page’s context lines. Signed-in flags sync through the profile. Open the updated Quran reader once in each browser that has older signed-in flags to import them. Guest flags stay on that device.

Verified in desktop and touch browser tests covering both toggles, persistence across page loads, concealed words, dictionary access, Practice assessments and review menus. Tested regular and cross-page reviews before and after reveal. Visually checked the tooltip, ayah menu, Practice page and desktop and mobile reviews. Verified migration, removals and offline retries in separate desktop and phone browser contexts with a simulated profile API. Checked flag updates, account isolation and preservation of history and preferences using a temporary MySQL table.

### Correct five Ibn Uthaymin commentary placements

The reader, search results and exports now place the passages on supplication at Muslim 2735c (Riyad 1499b), living as a stranger at Bukhari 6416 (470), Hakim’s refusal of gifts at Bukhari 1472 (523a), asking to accumulate wealth at Muslim 1041 (531), and the reward and spoils associated with horses at Muslim 1873a (1329b). Verified the old and new reader routes, Riyad headings, fresh exports, search documents and unchanged commentary IDs and text. All five corrected reports fall outside Fadail, so its total changed from 3,176 to 3,171 while its bilingual count remains 2,902.

### Keep Community articles at full reading width and author details within reach

The author sidebar and slide-out drawer share a compact profile layout with adjacent profile and follow actions, plus more articles by the author. Below 1366px, the submenu opens the drawer. On the smallest screens the avatar and chevron remain visible. The contents panel appears from 1080px and both sidebars share available space from 1366px, keeping the article at 740px when space permits.

Verified in Chrome at 17 widths from 320px to 1920px. The article measured 740px at all 14 widths tested from 991px upward. Checked both breakpoints, the close button, Escape, backdrop, simulated left swipe, reading position and resizing with the drawer open. The client TypeScript check passed.

### Switch Google accounts from the profile menu

- Saved email addresses turn soft white on navy when hovered or focused and return to gray afterward. Verified hover at 320 and 1280 pixels in Chrome, along with keyboard focus and pointer exit.
- Choose a saved account in one click, even if Google’s sign-in script is unavailable. Add another account using Continue with Google directly in the profile menu. The button requests the browser’s own account chooser (FedCM) where supported. Google can still require sign-in or consent.
- Guests use One Tap first. A sign-in request reuses an active prompt. The centered dialog is reserved for an unavailable prompt, a failed sign-in or an explicit retry. Dismissing One Tap does not open a second prompt.
- Switching accounts reloads the current URL across tabs to isolate private data and resets edit mode. Quran Study restores each tab’s reading position instead of jumping back to the first ayah. Expired saved sessions offer sign-in inside the menu. Signing in again updates the existing entry. Sign out selects the next saved account, while Sign out of all accounts revokes all saved sessions in this browser.
- Checked the local production build, client types and Chrome flows with simulated accounts on port 3006, including blocked Google scripts, prompt cancellation, cross-tab switching, sign-out and installed-app recovery. Inspected the button and fallback at 320 and 1280 pixels. Google’s button requested FedCM but its iframe returned HTTP 403 for localhost during testing. Live account selection remains unverified.

### Consolidate duplicate Rhetoric explanations

- The production data cleanup removed repeated panels at 47 ayat, including the two copies of برنامج لمسات بيانية at 55:13. Shared explanations retain the source credits for each ayah.
- Verified all 47 affected reader responses and all 10,797 Rhetoric search placements. The targeted update refreshed 626 documents and removed 796 retired IDs. The Ayah Study audit passed.

### Match Rhetoric headers to Grammar in Ayah Study

- Collapsible Rhetoric sections retain their descriptive headings and show source credits alongside them. Verified all six headers at 55:13 in Chrome at 390 and 1280 pixels, including wrapping, expansion and horizontal overflow.

### Try the Notebook Sampler without signing in

- Open the interactive [Notebook Sampler](/help/notebook/sampler) from Help, the Notebook guide or the Markdown guide. Edit and preview the full sampler, jump between examples, try Quran and hadith searches, open the table picker or search Help. Fullscreen, reset and Markdown download work without saving edits to Notebook or Drive. Note links use sample titles and file uploads are unavailable in the demo.
- The demo opens with editable class notes, a halaqah discussion, a Friday khutbah outline, a personal journal and a scholarly comparison table. Command buttons insert examples under the selected heading. The page and its search and sharing previews invite students, scholars and imams to take notes on Hadith Unlocked. The page includes formatted examples in its initial HTML, a canonical URL and a sitemap entry. Refreshed the public sitemap cache version.
- Guests can sign in above or below the sampler. Both actions change to **Open My Notebook** after sign-in. The practice note stays on the page and remains separate from saved notes.
- Verified both actions and draft retention with simulated Google sign-in on mobile and desktop. Verified guest searches and Arabic insertion in Chrome, inspected desktop and phone layouts, and tested topic navigation, preview, fullscreen, reset, download and reload. Checked the public links, no-JavaScript content, metadata and local sitemap.

### Browse Notebook commands by category

- The slash menu and `/help` group all 36 commands under Research, Basic blocks, Formatting, Media and Advanced in English and Arabic. Type a category name to filter commands, or try `/help media` to find instructions. Each Help entry explains how to use the command and lists its shortcuts.
- Verified both languages in Chrome, compared the menu with Help, checked arrow-key navigation across headings and inspected the desktop and mobile layouts.

### Pick a table size and insert writing blocks in Notebook

- Select `/table` or `/جدول` to open a grid with a 3 × 3 starting selection. Choose a size by mouse, touch or keyboard. Enter dimensions such as `/table 3x4` to skip the grid. The header counts as the first row, and the first heading is selected for editing.
- Added English and Arabic commands for tasks, toggles, contents, callouts, tips, warnings, code, definitions, diagrams, private annotations, local date and time, highlighting and bilingual columns. Updated command Help, the Markdown and Notebook guides and the sampler. The popup uses a lighter Mist Blue background independent of the paper.
- Verified with Chrome on desktop and mobile layouts, including Arabic touch selection, typed dimensions, keyboard resizing, cancellation, rendered Markdown and private annotation print output.

### Arabic slash commands in Notebook

- Type `؟` at a word boundary for the Arabic menu or use Arabic names after `/`. When the browser reports an Arabic keyboard layout, the slash menu opens right to left. The command language follows what you type. Use `/ق` for Quran, `/ح` for Hadith, `/م` for notes and `/س` for Help. Arabic and English commands share the same insertion preferences.
- Verified the Arabic menu and command Help in desktop and mobile Chrome. Tested keyboard layout detection with a simulated Arabic layout, Arabic spelling variants, headings, punctuation, source insertion, note linking and switching back to English.

### Clearer Markdown headings

- Markdown headings now vary by size, weight and spacing across editors, previews, Community, reader passages, EPUB bodies and printed notes. H5 and H6 use the body text color. Arabic follows the local type scale, including reader zoom. Hadith record titles keep their previous size.
- Verified with a local reader build, a mobile browser inspection of English, vocalized Arabic and mixed headings, and Playwright checks for editing, preview, print and bilingual reader zoom.

### Load more suggestions in Notebook and admin editors

- Notebook source, note and Help searches show up to 25 matches at a time. Admins can request more suggestions when adding similar hadiths, inserting or replacing virtual-book sources, or looking up narrators, graders and sharh titles. The next batch appends on request and the button shows how many remain when fewer than 25 are available.
- Collection, grade and exclusion filters stay active across batches. Changing the query or filters starts a fresh list. The reader’s Similar Hadiths section is unchanged.
- Verified desktop and mobile admin pickers with simulated edits, checked Notebook paging in Chrome, and compared consecutive read-only hadith, narrator and sharh lookups for missing or repeated results.

### Search and insert sources while writing a note

- Type `/` in Notebook to browse writing tools, link notes, or insert a source. `/q` searches Quran ayat without tafsir and `/h` searches hadith without shuruh. Both commands insert Arabic only by default. You can also choose both languages, translation only or a linked reference. Notebook remembers each source’s format separately on the device. Quran references support Arabic digits and en dashes. Escape stops searching until a new slash command starts.
- Type `/help` or `/?` followed by a phrase to search commands and Help guides. Select a suggestion to read it or press Enter for all matches, then close Help to resume writing. Added examples to Notebook Help, Markdown Help and the Notebook Sampler.
- Verified with local Chrome desktop and mobile layouts, scoped searches, Quran ranges, all four quotation formats, Arabic-only defaults, both Help shortcuts and cursor restoration, dismissed searches, keyboard navigation, note links, formatting and existing reference expansion.

### Add tashkīl to Arabic tables of contents

- Added vowel marks to 46,718 headings across 51 works, including topics, narrator names, alphabet headings and year headings. Used automated vocalization, comparisons with vocalized chains and editorial corrections. Incomplete source fragments retain their original spelling.
- Verified all 66,570 production rows against the original letters, existing marks, English titles and outline positions. All 62,754 Arabic headings contain marks. The canonical checks passed for 26 collections. A final search comparison covered every TOC ID and found all 46,565 eligible documents current.

### Simplify English tables of contents

- Readers now see direct topic labels, simplified narrator names, descriptions for unnamed narrators and Arabic letters alongside their Latin names. Removed the leading ✧ from 36,977 headings, replaced translation prompts and literal readings of names, and filled 14 “null” headings in Tirmidhi plus Kharshah’s entry in Musnad Ahmad.
- Compared all 66,570 production rows with the expected English, original Arabic and outline positions. Checked for blank labels, placeholders, stars and “Book of” or “Chapter of” wording. Verified the source checksums, topic assignments and canonical hierarchy with `npx tsx scripts/check-hadith-toc.ts` after matching the capitalization of al-Kawthar. A search index comparison found all 30,760 eligible documents current.

### Add Similar Hadith search

- Text, reference and filter searches skip hadiths already confirmed in the current list. Candidates and removed associations remain available. Verified against three live records with read-only searches, regression tests for both link directions and shared parts, and Chrome tests at 390 and 1440 pixels with simulated saves.

### Faster repeat reader builds

- Release builds reuse verified Brotli files across builds and identical asset paths, and skip duplicate page compilation when the server-function manifest is empty. The cache keeps one generation under `$XDG_CACHE_HOME/islamdb` or `~/.cache/islamdb`. A fresh local release directory reused 265 of 267 distinct assets and reduced the combined compile step from 25 to 17 seconds. Verified all 410 gzip and Brotli pairs, cache corruption recovery, reader type checking, four Chrome tests, staged health checks and rejection of a broken API.

### Tafsir and Translations modal headings

- Both tabs now show the surah name first, as in “al-Ṭalāq 65:7”. Tafsir keeps the verse-ending marker and omits the repeated reference before the Arabic text, matching the detail page. Verified in Chrome at 390px and 1240px and with four passing Playwright tests.

### Hadith and Qur’an image sharing

- Choose Portrait (4:5) or Square (1:1) and tap or hold the plus and minus buttons to adjust Arabic and translation sizes independently. The preview fits text on opening and format changes, skips repeated fitting during manual adjustments and prompts you to use Fit text before exporting an overflowing card. Copy image is the primary action. Phones keep extra actions under More sharing options, and desktop shows them beside the preview. Verified in Chrome at phone and desktop sizes with long hadiths, single ayahs, selected ranges, translator changes, touch and keyboard controls, clipboard and native share simulations, and PNG downloads at 1080 × 1350 and 1080 × 1080.

### Refresh recent notes

- Use the refresh arrow beside Recent notes on the site or in the app to reload the list without closing the draft or clearing the search. The arrow spins while waiting and becomes available again after success or failure. Verified in Chrome on desktop and mobile layouts with device drafts and simulated Drive updates, partial failures and retries.

### Notebook list formatting

- The live Markdown editor on the site and in the app now aligns wrapped text under the first word of each bullet or numbered item. Nested lists use compact, consistent indents. Repeated Markdown numbers display in sequence, and selecting a line reveals its original marker for editing. Verified alignment against saved previews in Chrome and tested nested lists, indentation and copying the original Markdown.
- Hashtags inside lists now stay clickable while editing on the site and in the app. Chrome tests compared live and saved links in nested, numbered, task and quoted lists and on continuation lines. They also checked that code, numeric labels and existing links stay untouched.

### Notebook hashtags and heading links

- Green hashtag links filter the notebook. Blue heading links jump within the note, even when their label looks like a hashtag. Heading IDs and link labels stay out of inline tags and tag renames. Click in preview or use ⌘/Ctrl-click while editing. Markdown Help now shows both link types side by side, with a link from the Notebook guide. Verified with parser tests and Chrome checks for heading jumps, tag filtering, Arabic anchors and the guide at desktop and phone widths.

### Notebook sync spinner

- The site and app show a small spinner at the left of the status line while syncing the current edit or rechecking an unverified copy. It stops on success or error and stays still while offline, waiting to retry or using reduced motion. Verified in Chrome at desktop and phone widths with delayed saves, a failed request, manual retry and a successful confirmation.

### Notebook save delays and false conflicts

- Backlinks, tag suggestions and title completion now use the notes already synced to the site and app. Older windows share overlapping Drive scans. Background folder checks and note counts no longer hold the save lock. If a write still has to wait too long, it returns a retryable 503 and the editor retains the draft. Drive status checks also retry temporary failures. Notebook verifies missing files before removing cached copies and detects outside Markdown edits even when the file still contains an old checksum. Diagnosed with production request and lock logs. Verified locally with both TypeScript checks, simulated Drive and database failures, and Chrome tests covering both editors, offline recovery and competing edits.

### Notebook numbered references

- Numbered references such as “Opinion #1” no longer create tags or appear in cached tag suggestions. Manually added numeric tags remain available. Renaming a tag leaves numbered references intact and warns if a numeric replacement would lose an inline tag. Verified the reported examples before and after the fix, ran all 10 notebook unit tests and passed the client TypeScript check.

### Community on the Hadith and Quran homepages

- On desktop and mobile, both homepages stack Community’s “What's on your mind?” composer and one public item above the library. At desktop widths of 992 px and above, the Hadith homepage places recent posts beside Community, the shelf and the reminder. The rail matches the Quran contents column and keeps its heading visible while the list scrolls. On smaller screens, recent posts follow the reminder. Both homepages request the latest 60 activity candidates in one round trip. Independent activity and reaction counts load in parallel. The Community wall retains its 20-item pages. Verified the activity order and counts against three consecutive wall pages and timed the first visible card in Chrome at 390 and 1440 px. Reader posts and reflections take priority, followed by recent replies, primary articles, microinteractions and shared articles. Repeat visits favor different authors within each group and avoid consecutive revisions when possible. Hadith includes Sharh, Sirah, History and Fiqh. Quran includes Tafsir and Quran-related History and Fiqh. Sciences follows subject tags. Both include Aqidah, Spirituality and Topical. Replies inherit public category and tags from their parent post. Compact cards place the date beside the author when space permits, limit reflections to three lines and keep action targets at least 44 px tall. Posts and articles with covers show a right-aligned square thumbnail up to 72 px wide on phones and 88 px on desktop beside the title and excerpt, all linking to the post. Missing or broken covers leave the full width for text. The shelf moves up if nothing matches. Guests can read replies and keep a draft through sign-in. On both homepages the action row uses the same icons, order, spacing and counts as the Community feed. Members can like, dislike, reply and repost. Posts and articles also show Share. Reply and the comment label open the same inline discussion. The label wraps below the icons on narrow phones or when counts need more room. The compact shelf retains swipe, snap and arrow controls. Desktop arrows flank the book covers and the catalog button fits beside the Hadith heading at tablet widths. Phones keep search in the shelf tabs and the support button clear of the carousel. Verified in Chrome at 320–700 px with live activity, three-line reflections, real covers, long titles, failed images, tagged articles, simulated sign-in and writes, category ranking, author rotation, pagination, hidden and unrelated items, source links, touch swipes and desktop and catalog checks. Checked stacking and resizing from 320 to 1512 px, rail alignment and independent scrolling, keeping a reply open through resizing, and catalog isolation in Chrome. Compared the action row with Community at 320–430 px and on desktop, including large counts, sign-in, simulated voting, reposts and replies. All 43 homepage and Community wall browser tests, the client TypeScript check and the local build passed.

### Community activity references

- Past and new reflections, reposts and likes now show readable references such as “Reflection on Fussilat 41:33-44” and “Abu Dawud 2146”. Passage links open the correct discussion, including from alerts. The public Atom feed and new notification emails use the same references. When the source is unavailable, activity falls back to a descriptive label without exposing a database ID. Verified against 84 active reflections and 489 source likes, checked both affected reflection titles in Atom, followed the Fussilat link in Chrome and passed the server build and 14 focused tests.

### Notebook sync and recovery

- The site and app keep a save status above the editor footer. Confirmed saves show their destination and the server’s save time when available. Offline drafts, cached copies, pending uploads, local write failures and rejected edits have distinct messages. Sync now retries the open note or checks for a newer copy. A failed local write keeps the editor open for recovery. Notebook records attempted uploads before sending, checks replies against the note and its text, bounds stalled requests and prevents older replies or Drive listings from replacing newer edits. Verified with the production build, client type checks, desktop and phone Chrome previews and simulated storage failures, interrupted uploads, timeouts, stale responses, account changes, conflicts and offline recovery.

### Notebook side panels

- Recent notes now uses the same gray panel, search, New note and All notes controls in the site editor and Notebook app. Drag the visible grip on Recent notes or On this note to resize either panel, or focus the grip and use the arrow keys. Each side remembers its width on this device, with separate widths for phone drawers. Verified with the production build, client type check, desktop and phone Chrome previews, and browser tests for dragging after scrolling, keyboard resizing, collapsing and reopening, heading navigation, search and returning to All notes.

### Notebook version conflicts

- The site and app now recognize recent unconfirmed saves when the server copy exactly matches a previously attempted edit. This avoids a false conflict when a save succeeds, its reply is lost and typing continues. For competing edits, compact buttons let you keep the open version or keep both as separate notes. Keeping the open version saves the other copy to local version history and rechecks for intervening changes before syncing. Verified with a production build, client type checks, desktop and phone previews and nine browser tests with simulated saves, lost replies, competing edits, retries and recovery.

### Notebook app tag cloud

- All notes now uses the same wrapping tag cloud as My Notebook in the desktop sidebar and mobile Filters panel. More frequent tags appear larger and bolder. Counts remain available on hover and to screen readers. Verified with a local production build, Chrome previews at phone and desktop widths, and browser tests comparing both pages’ tag sizes, weights, accessible counts and filtering.

### Full-row filters

- Tap the funnel to filter book catalogs, translation and Tafsir contents, hadith, history and Sharḥ chapters, Tafsir choices, Settings, Notebook tags and memorization progress. The field opens over the existing tabs, heading or progress summary. Desktop book and Settings filters open in the sidebar. The four contents tabs use tighter spacing on narrow phones. Escape or × clears the query and restores the row. Reduced motion skips the animation. Both homepage shelves keep their existing layout and behavior with a funnel in place of the magnifying glass. Verified with the local build, client type check, Chrome and WebKit previews and Playwright checks for touch and keyboard input, filtering, Back navigation, resizing and the homepage shelves.

### Mobile Quran contents tabs

- Below 992 px, Quran, translation and tafsir contents show Juz, Surahs, Manzils and Intros in one row. Desktop labels and section headings are unchanged. Verified in Chrome from 320 to 1280 px across all three views and by switching all four tabs in the embedded mobile preview on port 3018. Seven focused Playwright tests, the client TypeScript check and the local build passed.

### Notebook imports

- Image uploads can proceed while Drive notes are saving. Only initial attachment folder creation takes a separate lock. Creating or renaming notes reuses previously read titles for unchanged Drive versions, reducing repeated downloads during bulk imports. Verified with nine notebook tests including lock scope, byte preservation, account isolation, changed and missing Drive listings, plus the server TypeScript check.

### Reader startup

- When startup takes longer than 300 ms, a thin ring rotates around the HadithUnlocked or QuranUnlocked icon and fades away when the reader mounts. Later navigation keeps the existing progress bar. Reduced motion keeps the ring still. If scripts fail, the overlay clears after eight seconds. Verified in Chrome with delayed scripts on desktop and mobile, light and dark themes, reduced motion, a simulated fast mount and blocked scripts. The client TypeScript check passed.

### Notebook editor menus

- Note menus now have a solid background, border and shadow so the writing beneath stays out of the way. In the Notebook app, open the three-dot menu in the header on narrow screens or the footer on wide screens to find Notebook settings below the divider. All notes keeps its settings gear. Verified with browser checks for menu contrast, placement and opening settings at phone and desktop widths.

### Apps menu pins

- Pin as many available apps as you like. The fourth pin switches the Pinned section to two columns of short rows. Removing pins down to three restores the original cards. Search stays active when you choose **Edit pins**, and pinning every app no longer shows an empty search message. Open menus follow changes from other tabs on the same reader and keep guest and account lists separate. When browser storage is blocked or full, edits last until the page reloads. Verified in Chrome by pinning and unpinning all 18 guest and 20 member apps, checking order after reloads, switching accounts and tabs, and testing search, keyboard controls, navigation and storage failures. Inspected layouts from 320px to desktop.

### Notebook shortcut

- Select **Notebook** beside **Community** on desktop to open the current reader’s standalone Notebook in a new tab. The shortcut stays hidden on mobile, and the site name fits beside the controls on narrow phones. Verified both readers in Chrome on desktop and phone. The reader build, type checks and 15 focused browser tests covering the header and Apps menu passed.

### Notebook toolbar

- Removed **Open .md files** from the All notes toolbar. You can still open Markdown files from **Notebook settings → Files & sync** or **More notebook actions** in the editor. Checked the toolbar in Chrome at 390px and 1200px. The reader build, type check and all 10 file and settings tests passed.

### Deployment build

- Fixed TypeScript error TS2835 when the server build compiles the Notebook preferences test. The preferences helper now imports the shared theme with the file extension Node requires. Reproduced the failure and verified the fix with a clean server build, the compiled preferences test and the reader type check.

### Notebook install suggestions

- Dismissing either install suggestion hides both the My Notebook card and the app banner across existing and new tabs and windows for the current browser session on that reader. Both suggestions stay hidden across visits in the same browser profile when the browser identifies the matching installed Notebook, confirms installation or opens it standalone. Returning to an open note rechecks installation and hides the banner without reloading the note, even if the browser missed the installation event. A new browser install offer clears a stale installation marker. Verified with the production build and browser tests covering both reader manifests, session cookie expiry, blocked cookies, simulated installation signals and cross-tab updates.

### Notebook settings

- Open the gear in All notes or the app editor to preview six colors, text size and line numbers. Close to discard changes or save to share the appearance with the site. Preferences save to your account when signed in and on this device otherwise. Offline preferences are cached separately for each account. Switching accounts closes unsaved previews, and saving a panel preserves changes made elsewhere to untouched controls. Turn off Reopen last note to start in All notes. Direct note links still open the requested note. The panel also includes Restore defaults, Google Drive, Markdown file setup and Notebook help. Verified with a production build, client type checks, preference tests and desktop and phone browser checks covering account switches, cached startup and edits from another device.

### Home Screen sign-in

- On iOS and iPadOS 17.2 or later, adding Hadith Unlocked, Quran Unlocked or Notebook to the Home Screen while signed in can carry that session into the app. Existing installations may need one sign-in. Successful checks renew a secure, host-only cookie for up to 400 days. Apps retry interrupted checks, use tab storage if persistent writes fail and check for sign-out when returning to the foreground. A later sign-in or sign-out takes priority over pending recovery. The Quran library stays in place while member translations load. Verified cookie transfer and revocation over local HTTPS with simulated accounts. Chrome and mobile WebKit tests covered relaunches, damaged storage, offline recovery, account changes, sign-out and scroll position during a delayed refresh. API checks covered same-origin access and current permissions.

### Notebook Markdown files

- Installed Notebook apps on both readers can open local `.md` files in supported desktop browsers. Choose **More notebook actions → Open .md files** or use **All notes** for optional default-app instructions and a file picker. Operating-system file launches bypass setup. Local edits stay separate from Notebook sync. **Save file** checks for outside changes before writing, and **Download copy** is available when the original cannot be updated. Verified Chrome manifest parsing, simulated launches, browser file writes, external edit protection, UTF-8 and line endings. OS defaults were left unchanged.

### Notebook sync feedback

- The site and app editors show when an edit is saved locally, when the next sync attempt is due and when sync succeeds. **Sync now** retries the open note without leaving edit mode. Offline edits show that sync resumes on reconnection. A single failed request no longer implies a server outage, and one note’s background failure no longer blocks or mislabels another note. Verified manual and automatic retries, reconnecting two offline drafts, simulated proxy and lock failures, and phone and desktop layouts in Chrome.

### Notebook workspace

- Recent notes and outline rows keep their text and icons readable when hovered, selected or focused with the keyboard. Verified the original white-on-white failure in Chrome, inspected the corrected sidebar and checked contrast in all three states.
- When an online, signed-in reader needs Google Drive setup, the same three-step wizard opens automatically on My Notebook, in the site editor and in the app’s All notes view. In the app editor, choose **Connect Google Drive** to start. A revoked connection prompts a fresh Drive check. If setup blocked a direct note link, Notebook retries that link after connection while it is still open. **Not now** keeps the draft open. Checked the modal on desktop and phone and simulated cancellation, retry, migration, reconnection and offline use.

### Notebook sync

- The site and standalone app now use the same Recent notes order and record local edit times for typing, manual saves, replacements and tag renames. Renaming a tag also saves the earlier version. Deleting an open note closes it in the other window, and deletion checks for newer edits. A delayed page of notes is discarded after an account switch. Verified edits in both directions, shared history and deletion in Chrome on both readers. Updated browser checks for save messages and for rows rendered on demand after scrolling or resizing.
- An open note follows changes saved in another window. While online, a clean account note also checks for updates on return, reconnection and once a minute while visible. If two windows write before either sees the other edit, Notebook saves the competing draft separately. For a Drive conflict, **Keep both versions** preserves the Drive note and saves the local draft as a copy. Verified in Chrome with two windows, a delayed notification, an older server response and simulated Drive updates and conflicts.
- Open **More notebook actions → Version history** below the editor to compare earlier text and recover a separate note. Notebook keeps up to 20 recent snapshots per note in this browser, separated by account. Verified comparison and recovery in Chrome and inspected desktop and mobile layouts.
- Pending account edits now retry automatically after temporary failures, when connectivity returns, when Drive reconnects and when you return to the reader. A reader tab on the same site can resume uploads after Notebook closes. If all tabs are closed, syncing resumes on the next visit. Signed-out drafts stay on the device, and conflicting notes still need review. Verified automatic retry after a simulated service failure, Drive reconnection, latest-edit recovery and uploads from existing and new reader tabs. All 45 focused Chrome tests, five Notebook unit tests, the local build and the client type check passed.

### Notebook icon

- Note controls across the site now use the Notebook app’s outlined cover and solid ribbon. The full-color app icon and paper colors on minimized notes stay the same. Checked Hadith, Quran, Tafsir, My Notebook and minimized notes in Chrome at 390px and 1280px. The local build and all 20 Notebook and account menu tests passed.

### Standalone Notebook

- My Notebook highlights offline writing in a separate window only when Google Drive is connected and ready. In a browser, the editor and All notes show a compact navy **Install Notebook** banner for connected users. It opens the browser installation prompt when available or links to the guide. The installed app hides the banner. **Open app** and **How to install** leave My Notebook open. Select **×** to hide the card for the rest of the tab’s session. Verified connected and disconnected states, a simulated install prompt, both links, keyboard and pointer dismissal, reloads, navigation, a fresh tab and blocked storage writes. Checked phone and desktop layouts on both readers and confirmed the card stays hidden in the app’s All notes view.
- Install Notebook from either reader to write in its own window without the site navigation. Search Recent notes, start a note, browse All notes by tag or jump to headings. The app resumes the last saved note for the current account or device even with extra launch parameters. Direct note links take priority and missing notes show one error. Reading links and the Community editor open separately. Wiki links stay in Notebook.
- The Help index and [My Notebook guide](/help/notebook#install-notebook) introduce the app with links for both readers. Chrome installation steps are open by default. Expand Safari, Microsoft Edge or Firefox for instructions by device. The guide covers Safari’s separate storage on Mac and a bookmark option for browsers without installation. It also explains the site’s mini editor, phone controls, device drafts, Drive sync, sharing and exports.
- After an online visit, the app can edit notes stored on that reader’s site while offline. Signed-out drafts stay separate from account notes. Verified Chrome installation and standalone launch in a temporary profile, offline editing and relaunch on both readers, and offline Markdown export. Checked desktop and phone layouts, guide navigation and launch links. Tested the expandable installation steps in Chrome, Firefox and WebKit with JavaScript enabled and disabled. All 40 focused Chrome tests, the local production build and the client type check passed. Account and Community tests used simulated data.

### Quran citations in Sharḥ translations

- Corrected 357 Quran links in 192 English explanations across 18 works. The links now open the cited ayah or range, including 12 ranges that previously opened only the first ayah. English Sharḥ edits, translations and revisions for hadiths and headings now convert legacy links when the label and destination agree. Study section links without a verse label and links to specific Tafsir or translation editions stay intact.
- Verified all 219 referenced ayat against the production Quran, compared all 192 updated rows and search documents, and checked links on 23 live pages. Followed 7:170, 75:3–4 and 9:95–96 in Chrome. The server type check and 13 citation, editing and cache tests passed.

### Recovery for older reader links and missing covers

- Slash links such as `/11/2` and `/tafseer/11/2` open Quran Study section 2 of Surah 11 (ayahs 15–24). If a section is missing, the error page can suggest an ayah. Missing subsections offer their verified parent section. Archived error links retain the requested edition and heading numbers. Explicit references such as `/11:2` open the ayah. Encoded passage links, old Quran error links and copied references with trailing spaces also recover.
- Guests opening Khattab links get the standard 404 page with a link to the same passage in Sahih International, the default translation. If a reference is invalid, the link offers the verified parent section or the default translation’s contents. The passage opens only when selected. A verified session restores Khattab at the original URL.
- Old Misc and Similar Hadiths links open verified collection entries and reports. Moved commentary links follow the current source when the commentary exists there. New Misc source links stay in the public collection. Old tags open search, activity pages open Community and retired feeds open the Atom feed. Public commentary covers, legacy EPUB downloads and imported images used in published posts resolve again.
- Replayed seven days of production 404s against local routing and the current catalog. Verified 4,620 hadith and commentary requests against sitemap destinations and generated all 28 requested commentary covers. All six current sitemap paths that logged a 404 returned 200 on live retest. Rebuilt the reader and verified the revised routes with the client type check, seven unit tests and seven Chrome tests. Replayed 124 archived section error requests and checked missing subsections against the current outline. Checked guest 404s at desktop and phone widths, followed the links for a verse, range, section and book, and verified simulated member access.

### Search filter visibility

- With one primary category checked, the search dialog and results page show only its related sections. All primary checkboxes remain available. Clearing the category or checking a second one restores the full list, including previously selected books. Verified all eight categories and selection changes in Chrome, inspected desktop and mobile layouts, and passed 10 browser tests, the client type check and the local build.

### Copied Arabic search links

- Search results, suggestions and autocomplete ignore invisible bidirectional controls before matching and cache lookup. Verified the reported link with a leading right-to-left mark and its clean equivalent returned identical results starting with Bulugh 979a on the rebuilt local reader. Recent searches now clean links before storage and merge duplicate queries while retaining the newest filters. Existing guest history is repaired on read and account history is cleaned on read and persisted on the next history update. Verified storage, reopening the saved link and revisiting the marked URL in Chrome. All 30 history and search tests passed.

### Quran references in search results

- Study results show one pill for the result type and retain the linked study title and author without the provider label. Quran, translation, Tafsir and study results pair the Surah short name with the verse number or range. Referenced verses wrap in the standard Hafs font with a numbered marker for each ayah. The search response cache version changed so earlier previews are refreshed. Verified bilingual references, all five study destinations, mobile and desktop wrapping, highlighted matches and multi-ayah markers in Chrome. Client and server type checks and nine search unit tests passed.

### Arabic phrase search

- Arabic-only queries now use Meilisearch’s Arabic locale. Mixed-language queries retain automatic detection. Unquoted Arabic searches of 3–10 words prioritize the original phrase and try up to eight alternatives that change an article, attached particle or pronoun on one word. Verified both supplications and Quran 4:11, 4:12 and 5:106 against the live index with local code. Checked pagination, facet counts and locale selection, and ran the search and Meilisearch tests.

### Hadith book browsing

Chapter cards keep the grade visible and omit attribution and chain classification. A single collapsed row groups the source and canonical breadcrumbs with “also in” links. Footnotes, notes and locations start collapsed and expand independently inline from one-line previews with blue chevrons aligned under the grade dots. Virtual notes use the same compact spacing without the sidebar indent. English and Arabic labels remain available to screen readers. Opening or closing either language updates both columns for that hadith. Individual hadith pages retain their full metadata. Verified with the client TypeScript check and Chrome on port 3006 at 1280px and 390px using Bukhari 1/1 and the individual Bukhari 1 page. Checked one-line previews, independent expansion and keyboard collapse in Tirmidhi 2, Abu Dawud 5090 and Riyad 0.01. On Riyad 1/1, confirmed that the virtual note and location chevrons line up with the grade dot in both languages at both widths, collapsed and expanded.

### Hadith attributes and notes

Arabic classifications, grades and source references are 18% smaller. In both languages, footnotes, editorial notes and virtual notes now match the attributes’ font size and line spacing. Hadith body sizes are unchanged. Verified in Chrome on the rebuilt local reader using Bukhari 1 and Abu Dawud 5090, plus sample note and nested footnote markup at 1280px and 390px.

### Admin hadith revision

The admin Revise action and the IslamDB revision skill now share instructions for speaker attribution, paragraph breaks and ALA-LC prayer transliterations followed by their meanings. Admin revisions stop before saving if the model mixes bold asterisks with underscores. Verified the TypeScript build, two compiled regression tests, skill validation and a read-only prompt for Abu Dawud 5090.

### Fadail and Mujtaba quotation and prayer review

Revised 455 shared reports across 229 Mujtaba and 253 Fadail entries. Separated speaker changes and narrator notes, removed a duplicate note in Abu Dawud 5090 and marked all three prayers there as Prophetic speech. The revision skill now uses triple asterisks for Prophetic recitations and a blank line before each meaning. Verified 5,774 paragraphs across 1,219 reports with the reader’s Markdown renderer, including 308 Prophetic recitations and 68 other recitations. Checked Abu Dawud 5090 visually in Chrome.

### Clearer reading choices on book pages

- Start reading remains the primary button. Read as EPUB is now a smaller, muted inline link with a book icon and a 44 px tap target. Inspected Fadail in Chrome at desktop and phone widths and verified the action styles and destinations on translation and tafsir pages in Playwright.

### Hadith paragraphs

- Arabic and English narrations and chains now start new paragraphs at 3,705 single line breaks across 1,337 hadiths. Verified every updated field against the expected text and checked the live reader for separate paragraphs in Bukhari 110 and preserved emphasis in Bukhari 1423.

### One turn per trackpad swipe

- The desktop EPUB and Mushaf readers ignore uneven momentum and small reversals after a page turn. Trailing ticks no longer keep the next swipe blocked. Replayed the same wheel sequence in Chrome on Fadail and Mushaf with animation enabled. Both advanced one spread instead of three. All six gesture tests passed on the rebuilt local reader, including follow-up swipes in both directions and mobile scrolling mode.

### Mujtaba 3 dialogue

Separated the speakers in Arabic and English and marked the Prophet’s words after the embedded chain. Added this case to the revision skill’s checks. Verified both quotation spans in the public reader, the saved Arabic letters and vowel marks, the compilation snapshot and the search document.

### Faster EPUB page turns on wide screens

- Page turns now lay out only the entries visible on each animated spread. The live chapter and animation timing stay unchanged. In local Chrome checks on Fadail, the first moving frame on three within-chapter turns arrived after 36–78 ms, down from 166–194 ms. Opening a new section still requires layout. Visually inspected the turn and passed four Playwright checks covering forward and backward turns, Arabic direction, mobile scrolling and Fadail navigation.

### Continuous EPUB reading on phones

- Below 760 px, readers scroll vertically inside the parchment and the next section loads automatically. Mobile bookmarks save the position within a passage, footnotes and return links scroll inside the book, and the guide describes the new controls. Wider screens retain facing pages and page turns.
- Verified in Chrome with simulated touch scrolling from the Fadail introduction through 1a into 1b, visually inspected the transition at 390 × 844, and checked desktop pagination, bookmarks, Contents, text resizing, full screen and footnote navigation in Playwright. Client type checking passed. Five existing translation and footnote assertions also failed on the previous build.

### Hadith revision skill and recited prayers

The local `islamdb-revise-hadith` skill reads the editor’s bilingual revision prompt directly from the application. It pairs each quoted dhikr or dua with an ALA-LC transliteration followed by the English meaning in italic parentheses, following Abu Dawud 832. Validated the skill, checked the server types and loaded all 1,219 distinct sources in Fadail and Mujtaba through its read-only helper.

Revised 1,187 shared reports, including chain boundaries, speaker changes and placement of scholarly notes. The two collections now include 355 recitation and meaning pairs across 257 distinct reports. Restored the opening of Ibn Umar’s dream and all three repetitions of his plea in Fadail 74b. Verified all 1,267 placements against saved fields, compared Arabic letters and vowel marks across chains, texts and notes, confirmed titles and grading IDs were preserved, checked all updated search documents and inspected 28 rendered pairs on six public pages.

### Tighter paragraph spacing in reader content

Hadith, Notebook, Community and other shared prose views now use an 8px paragraph gap, including between paragraphs within a list item. Rebuilt and restarted the local reader and verified 8px Arabic and English paragraph margins in Chrome on Abu Dawud 832 at 390px and 1280px. Checked computed margins in all four shared content styles.

### Spiritual titles and hadith formatting in Fadail and Mujtaba

Added 991 English titles while retaining existing editorial titles. Revised punctuation, paragraph breaks or quotation formatting in 727 source reports, including transliteration and meaning for selected duas. Filled eight missing English translations. The changes follow shared reports into their source books and other compilations. Verified all 884 Fadail and 383 Mujtaba entries against the saved reports and checked that Arabic wording, vowel marks, chains, notes and grading IDs were preserved. Confirmed all 1,060 updated search titles and both reader snapshots, refreshed the production cache and checked public pages including Fadail 259, 275 and 276 and Mujtaba 380.

### Community link previews

Standalone links in Community notes and the feed now show a cover when available, title, description and original link label. Link labels use the theme accent. Thumbnails align with the top of the text on mobile and stay centered on desktop. Adjacent repeats of the same raw URL collapse into one card. Links remain usable if metadata fails. Verified the Fadail al-Aamal post and feed in Chrome at 390 and 1440 pixels. Three browser tests passed, including a simulated preview outage, and the client type check passed.

### Virtual books prefer matching Sunan al-Nasa’i reports

Updated 102 references from al-Sunan al-Kubra to Sunan al-Nasa’i and removed 23 redundant Kubra variants from Riyad and Bulugh. Existing Sunan entries retain their numbers. Verified all replacements, removals and retained entries in production reader snapshots and checked that all six linked commentaries follow the correct reports.

### Search result count removed

Search pages no longer show the total beside the sorting controls. Verified in Chrome at 420px and 1280px that filters remain visible and the sorting controls stay right-aligned. The client TypeScript check passed.

### Recent searches and Mushaf position across devices

Signed-in readers can reopen their six most recent distinct searches with filters and resume the last Mushaf page on another device. Practice and review leave the reading position unchanged. Manual bookmarks remain independent. Guest history stays on the device and is not imported into an account.

Verified with client and server TypeScript checks, history validation tests, Chrome tests with two isolated sessions sharing a simulated account and separate guest checks, and a temporary MySQL table covering profile updates, bookmark preservation and account isolation.

### Mist Blue search controls

- The sticky mobile Search filters bar places its slate count beside the right chevron. Recent searches use Mist Blue and active filter pills use a deeper blue across the search dialog, results pages and shared filter controls. Checked the light and dark pill colors in Chrome. Eight focused browser tests passed, including count alignment at 320px and 390px.

### Sticky mobile search filters

- The full-width Search filters bar stays below the mobile navigation while results scroll. It shows the active count and opens a separately scrollable menu with selected groups first. Desktop keeps the sidebar. Verified open and closed scrolling on 320px general search and 390px Quran results, the last filter, desktop group order and retry after an outage in Chrome. The client type check and local build passed.

### Mist Blue in Ayah Study

- Expanded bands and Gloss and Qiraat word selectors use the Grammar header’s Mist Blue background and Slate Blue text. A stronger outline marks the selected word. Similar and Mutashabihat now use the same outlined cards with regular bilingual reference links. Checked desktop and mobile at 2:234 on port 3006. Five browser tests passed, including comparisons of rendered colors and card styles.

### Ayah Study tab spacing

- All seven tabs fit on one row at desktop reading width. On phones, a lone last tab stays centered at the same width as its neighbors. Very narrow panels stack the tabs. Abrogation now has space above its heading and consistent insets around the Arabic text. Checked 2:234 on port 3006 at 1320, 390 and 320 pixels. Four browser tests passed for tab alignment, in-place loading, keyboard navigation and Qiraat selection.

### Shorter Ayah Study tab label

- The Similar ayat tab now reads “Similar” and keeps its icon and count. Checked desktop and mobile layouts at 2:234 on port 3006. Three browser tests passed for related ayat, keyboard navigation and Qiraat selection.

### Search filter groups

- Selecting Hadith, Sharh, Tafsir, Translation or History opens its subgroups in the search dialog and results sidebar. Clearing the parent closes groups without individual selections. The existing chevrons still work manually. Verified all eight groups in Chrome, including retaining Bukhari after clearing Hadith and narrowing Tafsir to Grammar. The client type check and local build passed.

### Ayah Study search

- General and Quran searches now support separate Grammar, Rhetoric, Qiraat, Gloss and Abrogation entries. The Ayah Study filter group narrows results by type. Each result shows both badges, its Quran reference, the Tafsir-style Arabic ayah preview, source and matching excerpt. Results and suggestions open the corresponding study tab and entry, including in the Mushaf modal, with matching words highlighted in supported browsers.
- Rebuilding search splits Al-Jadwal into sections instead of returning a duplicate Tafsir hit. الفوائد stays under Grammar. Shared notes retain their ayah references, and word-level Qiraat indexing uses the reader’s preferred readings and saved corrections. The edit queue refreshes affected documents.
- Verified 78,582 unique study documents in an isolated build and tested a separate sample index. Both TypeScript checks, local builds, 47 focused server tests and 15 Chrome checks passed, including result-to-entry navigation for each type and mobile Mushaf Study.
- The main Tafsir filter includes Ayah Study and expands its five types directly above Tafsir Book Groups. Selecting an individual type narrows the search. Quran results and suggestions share the same Quran, Tafsir and Translation defaults. Verified the expanded filters, switching between Tafsir and Grammar, and the Quran search form in Chrome.
- Published 78,582 Ayah Study documents to the shared production index. Verified every ID, category, ayah reference and link before replacing 3,257 Al-Jadwal Tafsir search entries. The source text remains intact. On the local reader, the quoted Grammar query "لام الجحود" returned 32 matches. Both TypeScript checks, 61 focused server tests and 26 Chrome checks passed. Autocomplete tests account for dictionary and surah introduction results.

### Search cache isolation

- Readers sharing a cache now keep results, suggestions and autocomplete separate by Meilisearch index. All 14 reader cache tests passed. Before publication, alternating the same Grammar search for لام الجحود twice in Chrome consistently returned zero results on the main index and six on the study sample.

### Sunnah of the Day

- The reminder takes up less space with tighter spacing and smaller Arabic and English text, especially on phones. Verified in Chrome with the updated stylesheet at 320, 390 and 1280 pixels, including a long reminder on the narrowest screen.

### Consistent Ayah Study headers and in-place Abrogation

- The matching-ayat control, Qiraat, Grammar, Rhetoric and Abrogation share light headers. Abrogation opens below the tabs and keeps the reader in place while loading or retrying. Checked all six tabs in desktop light and mobile dark views at 2:234. Verified delayed responses at 1320 and 390 pixels and ran the Grammar and Qiraat browser tests including Mushaf Study.

### Compact Midnight Qiraat menu

The open Qiraat menu uses tighter bilingual rows and highlights the selected reading in Midnight. The Qiraat and Script toolbar controls retain their original appearance. A short vertical line separates Script from the reading modes.

Rebuilt and restarted the local reader. Verified in Chrome on /quran:2:144 at 1280, 390 and 320 pixels that the divider fits after Script, both toolbar controls have transparent backgrounds and the selected Qiraat row retains the Midnight gradient.

### Removed the duplicate Qiraat tafsir

- Removed the standalone Qiraat tafsir from the catalog and search. Verified that the production catalog and search return no matching tafsir, all 6,222 passage rows are gone, and the 277 separate Quranpedia Qiraat records remain.

### Bilingual surah references and verse endings

- All 114 introductions now compare five verse-counting traditions. Sabaʾ and al-Mujādilah have their missing counts restored. Eight other comparisons record corrections or alternative totals. Linked examples in 74 introductions show how verse endings can differ even when totals agree. Quran numbering and reader URLs are unchanged.
- English headings follow the Arabic section structure. Both languages link to the same HadithDB records within each surah. Added 94 links, retaining printed references and distinguishing parallel reports and differences in wording.
- Verified all 114 bilingual database records and search documents, 980 sections per language, rendered references and footnotes, and 522 distinct HadithDB destinations. Checked seven introductions through MCP and five in Chrome across desktop and mobile. The audit and guarded backups are in `var/surah-audit/`.


### Ayah Study Rhetoric

- Quran Study and the Mushaf Study modal show Rhetoric after Grammar when the selected ayah has Arabic notes. Entries load on demand and share Grammar’s chevrons. The first opens automatically and each source remains visible when collapsed. The December 26 Quranpedia import retained 9,323 distinct notes across 3,944 ayahs after screening media captions and possible Tadabbur wa Amal overlaps. Al-Jadwal’s 974 البلاغة sections now open first in Rhetoric with the book title, author, ayah range and footnotes preserved. Grammar retains the remaining sections. This adds 805 ayahs for 4,749 total. Verified database readback, local builds, TypeScript, nine Chrome tests and desktop and mobile screenshots.

### Markdown dividers

- Horizontal rules in notes and other Markdown content now use the surrounding text color at 45% opacity for clearer separation. Verified visually in Chrome with the updated stylesheet across all four shared Markdown containers in light and dark themes. The 1px thickness and spacing are unchanged.

### Hadith Index performance

- Canonical reading pages and contents menus now reuse the full outline for each book, avoiding repeated counts across the Hadith Index. Verified with a local cache and production reads. Three concurrent requests returned the same 405 headings with one count query, and a warm request took 2 ms without recounting. TypeScript and all 16 Hadith Index and reader cache tests passed.

### Book link previews

- Shared book, introduction, chapter and passage links now show a square shelf cover with the same Arabic title as the shelf and the catalog’s short Arabic author name. Missing bylines are omitted. Changes to the shelf title, short author or book type give shared links a new image URL. Cached PNGs require revalidation. The text wraps inside a padded gold frame. Covers use the shelf’s Kitab Medium for titles and Kitab Regular for authors, with Noto Naskh Arabic for words containing unsupported letters such as پ. Verified 512×512 rendering for 122 catalog records, checked Makki’s renamed cover in Chrome, tested URL changes and matching contents and passage previews, compared the exported lettering with browser-rendered Kitab in Chrome and passed local Playwright checks for crawler metadata, PNG delivery and Quran branding.

### Fada’il al-A‘mal

- Added tashkīl to all 205 Arabic headings in [Fada’il al-A‘mal](/fadail) and corrected three transcription errors against printed pages 23, 76 and 83. Verified the public chapter and section lists and all 205 indexed titles, checked the rendered Arabic in Chrome, and confirmed that English headings, canonical assignments and all 884 report links were unchanged.

### Al-Adab al-Mufrad

- Updated 209 Arabic reports against Shamela 9647, including the names in 530, 698 and 975, the boundaries of 309 and 506, the transmission in 704, and 50 continuations including Anas’s comment in 352. Restored the truncated ending in 377. The three disputed names follow the EPUB, which abbreviates their chains. English still reflects the earlier edition. Verified all 1,326 records after commit, including unchanged English and notes and refreshed database search fields for each update.
- Reviewed 426 additional reports against the supplied Shamela 9647 EPUB and updated 175 Arabic records, ignoring honorific differences. Moved the dialogue in [513](/adab:513) out of the chain and removed a stray letter in [780](/adab:780). Literal EPUB readings in [910](/adab:910), [934](/adab:934) and [991](/adab:991) differ from the earlier text. Verified all 1,326 records after commit, including unchanged English and notes, and checked the database search fields for every update.
- Physical books support the same collapsible Note / ملاحظة as virtual books. Apply `server/sql/hadith-editorial-notes.sql` before running the updated reader or search indexer. [Al-Adab al-Mufrad](/adab) retains its Sunnah.com import credit and adds Shamela 9647 for 225 Arabic notes on 178 reports and wording changes in 133 reports. Nine heading notes appear on the first report under their heading.
- Checked all 1,326 saved records for unchanged chains, English and original footnotes. Verified the Arabic search field for each change and checked [report 6](/adab:6), the collapsed and expanded note on [report 25](/adab:25), and the [first chapter](/adab/1) in local Chrome. The English of report 6 still reflects the earlier reading.

### Community feed formatting

- Formatted posts and article excerpts now use the same Markdown renderer as the detail page. Links keep their color and underline, and feed controls no longer override heading or small-text styles. Arabic text uses the same font as the full post.
- Compared the Quran announcement in the feed and on its detail page in Chrome at 390px and 1440px. Added profile feed checks for link contrast, underlining and nested bold text.

### Book descriptions

- Removed the automatic credit line, “Digital source under review” message and “All credits” link from catalog dialogs and reader details. Kept the existing spacing and the footer link to [Sources and credits](/credits). Visually checked Fadail in both views and verified the Turath link on Credits. All six Chrome credits tests passed, including navigation at 390px and 1240px.

### Fada’il al-A‘mal

- Added Fada’il al-A‘mal to Beginner Books and renamed Personal Development to Tazkiyah, keeping the existing filter ID. Verified all three memberships, including Compilations, in the public catalog and checked the homepage shelves and search filters.
- Included Fada’il al-A‘mal in Sunnah of the Day. Checked all 877 eligible bilingual references and verified that the local reminder returns both languages and the canonical topic for [Fadail 1a](/fadail:1a).
- Added al-Maqdisi’s [Fada’il al-A‘mal](/fadail) under Compilations and credited Turath for the Arabic text and scan. Arabic notes identify 70 reports and 29 endings supplied from the printed scan with page references. Compared all 255 digital pages in Turath and Shamela, checked all 205 headings against 90 canonical topics, and verified all 884 reader entries and their indexed notes against 866 existing source reports. Checked the live catalog, canonical outline and sample entries including [report 10](/fadail:10).

### Compact Arabic reading text

- Surah, book and chapter introductions, Tafsir, Shurūḥ and hadith use the original hadith line height of 1.58 for Arabic body text. English retains 1.58 on desktop and 1.55 on mobile. Heading and font sizes are unchanged.
- Verified both languages in Chrome at 390px and 1440px, including commentary dialogs and passage zoom.

### Quranpedia content in MySQL

- The reader, dictionary, search and MCP now load Quranpedia material from MySQL. Gloss, Grammar, concise Iʿrab, Abrogation, surah briefs, Qiraat notes and corrections, numbering and the riwayat comparison no longer require packaged content files. Existing introductions, similar ayahs, Mutashabihat and riwayah pages retain their database tables.
- Importers validate by default. With `--apply` they replace the selected dataset in `quranpedia_records` and compare every stored record and its metadata before committing. Keep the table in database backups.
- Verified all ten migrated datasets against their sources, ran database integration tests with `QURANPEDIA_TEST=1`, checked both TypeScript projects and tested Study, Mushaf, Help, introductions, dictionary and MCP in local Chrome.

### Full-screen Mushaf keyboard navigation

- Arrow keys inside the Qiraat dialog keep the underlying spread in place. Verified with Chrome at 390, 700 and 1280 pixels.

### Slim Quran banners

The centered banner below Quran content now requests up to 320 × 50 on phones, 468 × 60 from 768px and 728 × 90 from 1024px. It still loads near the viewport. Hadith pages continue to use Google Auto ads separately.

Verified the slot dimensions in Chrome at 320, 390, 768 and 1280px with Google ad delivery mocked. Confirmed the Bukhari reader loads the AdSense script without a manual banner.

### Consistent bilingual reading typography

- Surah, book and chapter introductions, Tafsir, Shurūḥ and hadith now share English and Arabic text sizes, line spacing and passage zoom. Introduction headings follow the shared six-level Markdown scale, and hadith titles use the same H2 scale in chapters and standalone readings.
- Inspected local Chrome layouts on mobile and desktop. Checked both languages at default and 120% passage zoom, heading sizes, and commentary page and dialog typography at 390px and 1440px.

### Search and read surah introductions through MCP

- One MCP tool, `lookup_quran_surah_introduction`, accepts either `query` to search Arabic and available English introductions or `surah` to read the stored Markdown, reader link and shared snapshot metadata. Both modes support pagination. The existing verse search stays separate.
- Verified all 114 Arabic introductions and 24 available English texts against the search index. Reassembled both languages of Al-Baqarah through the local MCP endpoint. Tested tool discovery, input validation, search, pagination, general Quran results and autocomplete, and bilingual reader metadata. Both TypeScript checks passed.

### Bilingual references in Similar ayat and Mutashabihat

- Related ayat show the database surah title and verse number in English on the left and Arabic on the right, preserving lowercase “al-”. The translation and its credit appear inline without a translation picker. Updated both result caches so existing lookups receive the new fields.
- Word highlighting stays exclusive to dictionary examples. Verified all six cards across both tabs at 2:3 had no highlighted words in Chrome on desktop and mobile widths, checked the reverse link from 43:3 to 12:2 and passed client and server TypeScript checks.

### Quran Study hero placement

- Signed-in readers keep their place while the translation list refreshes. Verified in the existing Chrome tab at 2:45 that the hero remained mounted and aligned below the controls after reload. Added a signed-in browser regression test alongside the placement and slow reload tests.

- The selected ayah or range now appears immediately before the subsection containing its first ayah. The passage heading and earlier subsections stay above the hero. Direct ayah links and Next ayah scroll the top of the hero just below the fixed controls, while explicit fragment links retain their targets. Direct loads position the hero before the reader finishes starting, avoiding a flash of the passage and a second jump on reload. Verified one scroll on 2:35 with delayed images and confirmed normal browser scroll restoration resumes. Verified in Chrome at 390px and 1220px, checked Next ayah from 2:255 to 2:256, and passed the Playwright placement test for single ayat and a range spanning subsections.

### Transparent table of contents rows

- Quran, Tafsir, Hadith and Sharh contents now show the page background through each cell, with the existing row dividers intact. Inspected screenshots and verified transparent cells in Chrome at 390px and 1280px across all four Quran tabs and representative Tafsir, Hadith and Sharh tables.

### Surah introduction links and Quran contents

- The Juz/Siparas, Surahs and Manzils tabs and their contents rails now include Surah Introductions (مقدمات السور). Expand the collapsed chapter above the first entry for all 114 articles, or use the existing Surah Intros tab. Quran contents and Study headings use new outline Kaaba and single-minaret mosque assets.
- Numbered links now use `/quran/2/introduction` in the reader, navigation drawer, bookmarks, search, sitemap, review drafts and exports. Old links redirect and existing search hits resolve without an index rebuild. The collection remains at `/quran/introduction`. Other books retain their existing URLs.
- Verified all 114 sitemap paths, both TypeScript projects, nine passage-index tests and ten targeted Chrome checks including search, drawer navigation, legacy links and mobile reading. Inspected the Study icon and checked the collapsed and expanded chapter on Juz/Siparas and Manzils at 390px and 1280px in Chrome.

### Consistent reading sizes in ayah tabs

- All six tabs share Arabic (1.25rem) and English (1rem) body sizes that follow reader zoom. Detailed Iʿrab now matches the concise explanation. Verse scripts, controls, headings and footnotes retain their own styling.
- Measured body text in all six tabs in local Chrome at 100% and 120%, inspected desktop and mobile screenshots and passed four Playwright tests including Grammar size checks in Study and the Mushaf modal.

### Iʿrab in Quran Study and Mushaf Study

- Grammar keeps the word table and adds collapsed sections with outline chevrons for concise and detailed Iʿrab, morphology, rhetoric and benefits where available. The Quranpedia book 180 importer retains 5,895 explanations by al-Kharrat. Safi’s existing al-Jadwal passages supply the detailed sections with ranges and linked notes. The Tafsir catalog and selector omit al-Jadwal while existing links still open. Updated reader cache versions for the new data.
- Verified the source checksum and numbered headings, checked all 3,257 al-Jadwal passages for retained footnote definitions, ran both TypeScript checks and four local Chrome tests, and inspected desktop Study and mobile Mushaf screenshots.

### Midnight Apps launcher

- The hamburger opens a searchable grid with shortcuts to Sharḥ, History and Help. Edit pins selects up to six favorites in order, stored separately for guests and each account on this device. The floating support button stays behind the drawer.
- Verified with the client TypeScript check and local Chrome at 390px and 1200px. Checked pinning, removal, the six-pin limit, persistence after reload, Memorize filtering and navigation to Quran Dictionary.

### Quran search includes surah introductions

- General Quran searches and suggestions now include the 114 surah introductions alongside ayahs. Canonical sorting places each introduction before its surah’s verses. Explicit ayah and translation filters keep their existing scope. Verified the indexed URLs and tested Al-Ikhlas introduction text in local search, suggestions, canonical sorting and narrower filters.

### Gharib al-Quran in Study and the Quran Dictionary

- Quran Study and Mushaf Study share the Gloss tab for 4,775 ayahs. Browse all expressions or filter with the Qiraat word selector. Study, the dictionary and word lookups show all explanations with their books and authors together. Linked words retain their color without underlines. The dictionary groups 10,364 explanations by 3,048 vocalized lemmas, opens word lookups at the selected ayah, hides repeated contextual citations and restores focus after closing. Phrases and uncertain matches stay in Study. Dictionary search and MCP word lookup include the explanations. MCP ayah lookup accepts `include_gharib`.
- Al-Khudayri’s al-Siraj is consolidated with Quranpedia’s four works. The retired khadiri catalog entry remains hidden with all original passages preserved. Credits identify QuranEnc’s fuller text at 17:101, 25:65 and 43:49. Old tafsir links lead to Study or the dictionary, and saved tafsir choices fall back to Mokhtasar.
- To rebuild, run `node --import tsx scripts/prepare-gharib.mjs manifest.json meanings.json.gz` and repeat with `--apply` after review. Verified the December 25 checksum, all 20,211 explanations and corpus links, source coverage, the public catalog and search retirement, MCP lookups, both TypeScript projects, and desktop and mobile Chrome coverage for Study, Mushaf, dictionary, Qiraat and Credits.

### Quran home search

- Searching from /quran opens the same library search and results as / with Quran and Translation preselected. Older Quran search links also offer the full filter list. Clear all keeps the query and searches the whole library. Verified both entry points visually in Chrome with “mercy” and passed two Playwright tests covering suggestions, default filters, legacy links and clearing filters.

### Surah introductions and metadata

- All 114 introductions retain their URLs and now combine e-Quran and Quranpedia sections with 754 links to Quran Study. Dataset names and dates appear in Credits only. Scholarly references remain in the text. Each introduction opens with a Soft Midnight snapshot showing revelation type, ayahs, words and revelation order. The brief uses reader ayah totals and Quranpedia’s other values. The four classification differences are flagged. The count tables for 34 and 58 and the invalid range in 21 are withheld.
- The stage, prepare and apply scripts in `scripts/` audit original introductions, render the drafts and guard transactional updates and rollback against intervening edits. Keep `var/surah-review` for the original text and audit. Verified exact reconstruction of 114 originals, all saved articles and search document URLs, all rendered range links, client TypeScript and 13 Chrome tests covering desktop, mobile and Credits. Visually checked Soft Midnight on desktop, mobile and in dark mode.

### Consolidated Qiraat word notes

- Quran Study, Translations, Mushaf Study and the Mushaf 10 icon share one word explanation with grouped transmitter names. The original Farsh and Usul remain in the expandable full-page notes under the 10 icon. Quranpedia’s December 22 dump supplies 276 uniquely matched word positions with identical groupings across all 20 transmitters. Other positions retain existing word rules and editorial corrections take priority. Credits lists both sources. Verified page 367 in all four views in Chrome, Warsh word details on mobile, playback controls and scripts, inline edits, source fallback, Credits links and both TypeScript projects.

### Signed-out Quran library and search

- Khattab stays hidden from signed-out readers in the Quran library, All Books, shelf search and book groups, even when the browser restores an older catalog. Translation lists refresh after account verification. Returning to a saved page after signing out in another tab reloads it. Old search filters no longer expose the edition through recent searches, Edit search, sorting or pagination. Verified in Chrome with a saved Khattab preference, a stale shelf response after sign-out and a direct filtered search link.

### Scrollable notebook formatting toolbar

- Narrow note editors keep every formatting tool in one horizontally scrollable row. Swipe, use a trackpad or mouse wheel, or tab through the controls to reach Markdown help and the remaining tools. Verified touch scrolling in Chrome at 320, 390 and 646px in full-screen and mini editors. Seven targeted browser tests and the client TypeScript check passed.

### Mobile notebook drawers and ad-free editing

- Below 768px, Recent notes slides in from the left and On this note from the right. Both start closed, leaving the full writing area available. Selecting an entry, tapping outside or pressing Escape closes the drawer. Secondary header controls are in More, and desktop sidebars remain resizable. Notebook pages skip AdSense, and visible note editors suppress ads on the underlying page, including in mini mode. Verified drawer placement, scrolling, selection and desktop resizing in Chrome, and checked the Quran 2:255 ad slot when opening, minimizing and restoring a mini note.

### Shared mobile section menus

- Below 992px, Books and book contents, Settings and Quran Settings, Help guides and Credits use the same dropdown as Feed and Hadith headings. The labels remain Collection, Category and Topic. Desktop links and sidebars stay in place. Verified in Chrome at 320, 991, 992 and 1280px, including sticky Settings navigation, collection switching, topic jumps and scroll tracking. The client type check and 13 targeted browser tests passed, including opening Markdown help from the formatting toolbar on phones.

### Quran translation defaults and access

- Sahih International now leads the Quran translation shelf and carries the Default label in Settings. Study, comparisons, Mushaf practice, dictionary examples, sharing, search and public Quran links use it by default. Existing valid reader choices remain available. Khattab appears only after sign-in. Guests with a saved Khattab preference fall back to Sahih International, and guest APIs, downloads, search and the public MCP catalog exclude Khattab. Account-specific responses stay out of shared reader caches. Verified both TypeScript checks, 28 server tests and 27 guest/member API checks against the book catalog and search index. Inspected Settings, Study and the Quran shelf in Chrome and verified mobile and desktop comparisons, saved preferences and account controls in Playwright.

### Floating notebook

- Opening another notebook card or reader note keeps earlier minimized drafts in the dock. Switching mini editors parks the previous draft, and closing one leaves the others available. Prefilled titles and citations use the existing draft save path when floated. Remote notes remain available for retry after connectivity failures. Verified the original card-switch failure and fix in Chrome, checked desktop and phone layouts, and tested duplicate titles, reloads, overflow, full-screen changes and a simulated server failure.

- Minimize several notes into a row of folded-corner icons. Hover, focus or long-press an icon to preview the title, excerpt and tags. Click or tap to reopen a note in a small editor while browsing, or expand it to full screen. A +N menu holds additional notes. On phones the editor opens as a bottom sheet. The same tab remembers the minimized notes and active mini editor across reloads without storing draft text in session storage. Window controls stay beside the title. The footer keeps the small Save checkmark on one row with tags, Aa for text size and a More menu for file and notebook actions. Extra tags collapse into a count without a scrollbar. The editor clears the library support button, and outline jumps account for the editor toolbar. Verified in Chrome at 11 widths from 320 to 1280px, including navigation, reload, draft editing, account isolation and full-screen transitions. Checked five-tag footers at eight widths, including 320px and 490px, in both mini and full-screen modes. Checked six drafts in Chrome, including mobile long-press previews, overflow selection and restoring a different draft after reload.

### Community feed navigation

- Below 992px, Community now uses the same dropdown as Hadith headings. The bar shows Feed on the left and the current destination on the right. Desktop links stay in place. Verified the mobile layout, active destination, Escape key and Following navigation in Chrome, checked the 991px and 992px boundary, and ran the client type check.

### Community layouts

- Community keeps the feed and profiles in one column below 992px, with contributors underneath. Article and feed columns now share a 740px maximum, and the article sidebar adapts to available space. On narrow phones, the site name clears the theme control and article covers give the byline more room and contrast. Verified in Chrome across 320–1400px, including both sides of the 768px, 992px and 1400px transitions. All 11 Community browser tests passed after updating the owner-edit test to wait for signed-in controls.

### Tafsir ayah headers

- Removed English verse references before the Arabic text. The Arabic end markers link to Quran Study and retain keyboard navigation and current-ayah highlighting. Verified Tabari 83:7–11 in Chrome at 400 and 1280 pixels and opened 83:7 with Enter.

### Qiraat dropdown

- The filter matches Navigate Quran’s height, text size and padding and keeps the full placeholder. Verified both at 34px tall in Chrome and checked automatic focus, searching for Warsh and clearing the filter.

- Arabic labels now use Kitab at the existing size and line height. Verified the computed font and visually checked region, teacher and narrator labels in Chrome.

### Grammar and Qiraat in Ayah Study

- Quran Study and the Mushaf Study dialog now show a Grammar table for individual ayahs, with Arabic word types, grammatical roles and related words. Qiraat word notes stay expanded without a Word notes toggle. Buttons fit each word and wrap without stretching in Quran Study, Translations, Mushaf Study and the Mushaf 10-icon dialog. Verified all four layouts in Chrome and checked word selection and audio controls. The Treebank attribution appears only under Word meanings and grammar on the Credits page. Verified both source links and the removal of the Grammar footer in Chrome. The Ayah Study API serves sentence structure, token relationships and phrase boundaries for each ayah from NoorBayan’s Quranic Treebank via Quranpedia (2026-12-22). Run `node scripts/import-ayah-grammar.mjs syntax.json.gz` to rebuild the local data. Verified all 6,236 analyses against the dump and all 77,429 word positions against production. Checked local responses for 1:2, 2:255, 21:100 and 114:6, a 404 for 1:8 and both TypeScript projects. Three Chrome tests covered desktop Study, mobile Mushaf, Qiraat selection, long ayahs and words split across sentences.

### Abrogation in Ayah Study

- Quran Study and the Mushaf Study dialog show an Abrogation tab for 182 ayahs discussed by مكي بن أبي طالب in الإيضاح لناسخ القرآن ومنسوخه. Selecting it loads the complete Arabic passage with attribution and page number, including discussions where the author rejects abrogation. Verified all 182 passages and pages against Quranpedia book 2391, checked desktop 94:7 and mobile Mushaf 2:144 in Chrome, and confirmed the tab stays hidden at 2:135.

### Continuous Qiraat scripts

- Script image strips now meet edge to edge, with spacing only above and below the complete script. Verified Warsh at 83:8 in Chrome at 390 and 1,280 pixels. Both strips retained their original 169-pixel width with zero gap. All five recitation tests passed, including a new alignment check.

### Word notes above Qiraat audio

- The word selector and editable notes open above the audio list. Each expanded reading shows its highlighted word comparisons and available script directly, without repeating the explanations or requiring a “View script” click. Verified desktop and mobile Warsh at 83:7, script rendering, editing, filtering, and the client TypeScript check.

### Qiraat comparison filter

- Ayah Study defaults to “With differences” in Compare readings. It expands the preferred reading when it differs from Ḥafṣ, otherwise the first match. With no matches, word notes and the All Qiraat option remain available. The script and audio attribution stays on Credits. Verified 12 matches at 83:7, the empty result, the full list and Credits in Chrome. Ten browser tests and the client TypeScript check passed.

### Similar ayat and Mutashabihat comparisons

- Added 44 more reviewed Quranpedia phrase pairs (16751–16794) and 17 directional Similar ayat links across 15 pairs. Counts, lists and relationship exports include the separately attributed Quranpedia links. For these links, coverage measures matched words against the source length and similarity measures twice the ordered matching word count divided by both verse lengths combined. Verified all 88 phrase ranges and all 17 links with reciprocal matches in production.
- Mutashabihat excerpts now count words without standalone pause signs or a prefixed basmalah. Verified in local Chrome at 2:264, 12:64 and 15:73. Regression tests for the 2:264 comparison with 14:18 and the reverse link from 43:3 to 12:2 passed twice.

- Added Quranpedia comparisons for 2:264 and 14:18, 2:89 and 2:101, 2:112 and 31:22, and the six endings أرحم الراحمين and خير الراحمين (including 23:118). Verified Arabic word ranges and reciprocal links in production groups 16747–16750. Confirmed existing groups 15363 and 16274 already cover 2:48 with 2:123 and 7:43 with 10:9 and 18:31. No memory aids or media were imported.

### Shared Qiraat explanations

- The Mushaf 10 button, Ayah Study, Quran Study and Translations now show matching الفرش and الأصول passages beside the selected word. Page-only matches have their own word buttons. Only the Mushaf 10 button opens the complete page notes and PDF citation. Ayah Study retains the selected word’s excerpts and hides empty word panels. Verified pages 10 and 588 in Chrome, all ten Qiraat display and editing tests, and client TypeScript. The هُزُوًا note at 2:67 includes a concise explanation and expandable original. Matching preserves vowels during deduplication. Edited page notes supersede the print transcription and invalidate affected Study responses.
- The reader and offline review use the same Mushaf word positions. Native dialogs stay interactive during full-screen editing, and the Mushaf caret leaves the ayah number clickable on mobile. Verified all 604 pages for quotation matches, checked page 10 in Chrome across the three entry points, and tested editing, cache tags, navigation, alternate scripts and both TypeScript builds.

### Quran reading rules

- Restored 306 missing word labels, moved الم to word 1 at 2:1 and cleaned ten quotation artifacts, including three empty notes. Added the opening and imālah distinction for شَاءَ at 42 positions, including a new rule at 43:20. Repeated words keep separate positions and existing editorial notes take precedence.
- The regular importer and `node --import tsx scripts/repair-qiraat.mjs` share these corrections. The repair previews by default and backs up affected rows before `--apply`. Verified the 339 changed production ayahs, all 29,671 word rules and the page 226 edit. Checked the reader service, replayed all 6,236 cached ayahs offline and confirmed a second repair proposed no changes.

### Inline Quran names and bilingual Mushaf search

- Admins can edit English and Arabic names with the usual inline pencils in the book catalog, Qiraat selector, audio headings and Quran contents. The 21 Mushafs and Quran Dictionary use book records. Regions, readers, narrators and recording labels share the reading catalog. Both al-Dūrī routes use one narrator. Full titles remain independently editable for Arabic grammatical endings. Arabic Mushaf and Qiraat names require vowel marks.
- Fast Search shows both titles and opens the selected edition. Search accepts names with or without diacritics, including reader, narrator and transmission names. Help, recognized rule attributions and recording labels use the catalog while preserving source text. Whole-word reading differences retain their red highlighting regardless of stylesheet order.
- Seed with `node --import tsx scripts/seed-reading-names.ts --apply`. Production has 22 book records, 55 reading labels and seven staged Manzils in the existing contents table. The updated reader supports staged rows. After all readers are upgraded, rerun with `--apply --activate-manzils` to promote those rows in place.
- Verified all 21 edition links, both al-Dūrī results, all 6,236 ayat across seven Manzils, both TypeScript checks and 52 server tests. Chrome checks covered bilingual search, word rules, mobile and desktop inline controls and simulated saves. Four dictionary lookup and focus tests also failed on the unchanged reader.

### Compact Qiraat audio controls

- Circular play and pause controls sit beside each reading’s name. Expanding a reading adds an icon-only stop button and a slim progress bar below the name. Screen readers announce each action and reading. Checked the layout in Chrome at 320, 390 and 1,440 pixels and ran the recitation browser tests.

### Shared Quran reading bar

- The Qiraat selector now appears wherever the Quran reading bar is shown, including Quran and Tafsir contents. Only Mudhakkir hides it. Tafsir source ayat follow the shared reading, highlighting and ayah endings while commentary references stay unchanged. Verified visually in Chrome and with six desktop and mobile browser tests covering saved readings, script switching, Study, Mushaf, Practice and both Mudhakkir views.

### Qiraat guide

- Help and the Quran guide now link to /help/qiraat. The compact bilingual guide introduces qirāʾah and riwāyah, leads with the word comparison and lists the ten readers with their twenty transmitters. Recitation rules are planned for a later update. Existing /help/riwayat links still work, with a breadcrumb back to Qiraat. Verified direct visits and navigation in desktop and mobile Chrome, all three Help browser tests and client type checking.

### Qiraat in Mushaf and Study

- The ayah hero combines recordings and rules in one Qiraat tab. The selected reading opens first. Compare readings, filter to marked differences, view the script, or play, pause, resume and stop a recording without changing the reader’s edition. Detailed Arabic notes remain available for inline editing. Comparisons load independently of audio. Verified in Chrome with Khalaf 1:4, including pause, resume, progress reset and the 12 readings with marked differences.
- Restored red whole-word highlights in Mushaf while preserving the colored letter marks. Highlighted words show rules in the dictionary popup. Selecting one in the hero opens its comparison with Ḥafṣ. Where an English translation is missing, the Arabic rule remains visible with a labeled English comparison. Verified Khalaf page 21, Qunbul word selection, Warsh touch controls and navigation in Chrome, plus client and server type checks.
- The selector, comparison index, Help, credits and accessibility labels use Qiraat. Existing links and saved reading identifiers still work. Checked selector labels and switching readings in Chrome.

### Qiraat differences through MCP

- Both MCP tool descriptions include “Qiraat” and “riwayat” for discovery. A regression test checks both terms in each registered description.
- `lookup_quran_qiraat` takes a surah and ayah and returns sourced Arabic rules with editorial corrections and word differences from Ḥafṣ for 19 other riwayat. Unavailable comparisons are marked separately from readings with no recorded differences.
- `lookup_quran_qiraat_word` takes a one-based word position and riwayah alias with the surah and ayah. It compares the word with Ḥafṣ, includes Arabic rules and available English explanations, and returns the matching NQuran ayah recordings in order. The reader and MCP share recording selection and reject incomplete ranges. Word timestamps are unavailable.
- Verified against production data for Warsh at 1:4 and 2:255, Khalaf from Ḥamzah at 1:6 and Ḥafṣ at 1:4. All five audio URLs served MP3 data, including both parts of Warsh 2:255. Passed 30 focused tests and the server type check.

### Qiraat selection in Quran Study

- Study hero and passage ayat now match Mushaf’s red whole-word highlights while retaining colored reading marks. Verified visually in mobile Chrome at 83:23 with Khalaf and checked both views in Playwright.

- Study now uses the Mushaf Qiraat and script controls. The saved reading applies to passage Arabic, hero ayat and the translations hero, including variant highlighting and ayah endings. Translation references retain their canonical numbering. Verified in desktop and mobile Chrome with Ḥafṣ, Qālūn, Warsh and Khalaf. Client type checking and 11 focused browser tests passed.

### Qiraat word comparison

- Help and the Quran guide link to /help/riwayat. Search by Arabic word or reference and filter by surah, reading or change type. Select a word or transmitter to open the highlighted ayah in the Mushaf. Both word columns remain clickable without underlines, and variants share the Mushaf highlighting. Verified the Ḥafṣ and Qālūn links to 1:4 and inspected both columns in desktop and mobile Chrome. The table appends 50 rows at a time, including during fast scrolling. Search accepts Arabic and Persian digits, spaced references and common spellings such as مالك for مَٰلِكِ. Corrected missing word forms in compound rules, grouped equivalent alif spellings and excluded pronunciation-only entries such as the shortened kasrah at 2:260. Checked the displayed links through all 2,523 rows in Chrome. The index groups readings against Ḥafṣ and filters pronunciation rules. Corrected obsolete draft markers for 12 transmissions. Edition IDs distinguish compilation sources and remain unchanged. The index build now checks for unresolved review items. Replayed 405 decisions at 148 positions and checked connected forms on 6,720 pages, with no pending items. Compared 11,438 production records and 12,080 reader selections, confirmed an identical index rebuild and verified the corrected text and names on desktop and mobile at 2:260. Rebuild with `node --import tsx scripts/build-riwayah-index.ts` after refreshing the compiled riwayat sources. Verified all 19 alternate transmissions, 13 unit tests, client type checking and two desktop and mobile Chrome regression tests. Confirmed ayah selection for al-Bazzī 9:100, Qālūn 57:24 and Qunbul 2:37.

### Mushaf selection and editions

- The Mushaf catalog’s right rail groups the ten readers by region and lists their transmissions, with separate links for both Ḥafṣ scripts. Verified in Chrome that all 21 links match the catalog, searching for Warsh narrows the rail to Nāfiʿ in Madinah, clearing search restores all links, and the highlighted shelf retains three editions.
- Ayah Study now uses the open Mushaf’s reading, script and ayah markers, including when navigating across pages. Imported variants cannot overwrite the Hafs text through inline editing. Verified with client type checking and eight Chrome tests covering all three Study entry points, Khalaf 81:23, Qunbul 81:24, Warsh, Indo-Pak and navigation between pages 586 and 587.
- The Mushaf stays visible on the first ayah selection in edit mode while the translation loads. Verified by reproducing the disappearance with a delayed response in Chrome, then passing all 21 Mushaf selection tests after the fix.
- The Mushaf catalog now lists 21 editions and highlights Uthmani (Ḥafṣ), Indo-Pak (Ḥafṣ) and Warsh on the existing shelf. All 21 Arabic titles include tashkīl with grammatical case endings. Quran Help explains the 20 transmissions and both Ḥafṣ scripts. Reviewed all 21 rendered Arabic titles in local Chrome and verified that all 21 distinct catalog destinations appear in Help and that the shelf contains exactly the three requested editions.

### Quran recitation playback

- Non-Hafs playback follows the selected reading using NQuran’s ayah recordings. The player preloads the next ayah, handles split and shared recordings, and stops if audio is unavailable. The existing reciter preference applies only to Hafs. Verified with client type checking, Chrome tests for preloading, missing recordings and Hafs loops in Study and Mushaf, and live Warsh playback from 1:1 to 1:2 in Chrome.

### Mushaf review documentation

- Removed the standalone Mushaf backlog after checking its open and deferred items. The `--missing-rules` check still lists 237 descriptive explanations at 164 word positions for visual review. The per-surah comparison page remains deferred.

### Mushaf and Practice reading picker

- Removed the Draft badges from all 12 affected riwayat. The selected name keeps its leading checkmark and Ḥafṣ retains its Standard badge. Verified the picker in Chrome on mobile and desktop and checked all 20 narrator entries in the reading tests.

### Riwayah word forms and connected readings

- Corrected 23 entries on 21 production pages at 11 word positions. The corrections include the opening consonants at 3:13, 3:154, 6:109 and 17:69, the final vowels of ٱلرِّيَٰح in both transmissions from Abū Jaʿfar, and the connected reading for Ruways at 14:2. Ibn Wardān’s rules now retain the initial wāw in his name when the importer identifies narrators.
- Compared affected passages against NQuran, added checks for explicit initial letters, quoted vowels and missing case endings, and replayed 405 source decisions. All 6,720 middle-page scans aligned across 871,224 word positions. Verified 12,080 reader selections and 11,438 production records. Checked all 23 corrections through the public API and local Chrome reader. All 20 Python and nine reader unit tests passed.

### Draft riwayat on pages 22–581

- Corrected 84 production word entries at 16 positions across all 12 draft readings. Examples include ٱلْأَوَّلِينَ at 5:107, the singular ٱلرِّيحَ for Isḥāq and Idrīs at 35:9, and the small mīm at 42:30 when بِمَا follows مُّصِيبَةِۭ. Preserved lexical explanations alongside automatic saktah marks on rebuild.
- Added checks for retained dagger alifs and missing or doubled iqlāb marks across word boundaries. Compared the 84 affected readings with NQuran crops, replayed 6,720 Islamweb page alignments and verified 12,080 reader selections and 11,438 stored pages. Checked five examples through the public API and in Chrome. The draft labels and edition IDs remain unchanged.

### Practice readings and Warsh links

- Practice now offers the same 20 readings as Mushaf, with the riwayah before the script selector. Both modes share the saved reading and show non-Ḥafṣ names in browser titles. Mudhakkir stays on Ḥafṣ without replacing the saved reading.
- Older Mushaf and Practice links with `script=warsh` redirect to `riwayah=warsh` and retain other parameters. Warsh opens in its native script.
- Inspected the Practice toolbar in Chrome at desktop and phone widths, checked the HTTP 301 redirect and tested switching readings, restoring preferences and opening a Mudhakkir review.

### Mushaf browser titles

- Mushaf page titles now include the narrator and teacher between the page number and ayah range, except for Ḥafṣ. Checked server-rendered HTML for al-Sūsī, al-Dūrī from al-Kisāʾī and Ḥafṣ, and verified live title changes in Chrome in single and dual-page views.

### Mushaf reading and script choices

- Ḥafṣ appears with a Standard badge above the regional groups and remains under ʿĀṣim in Kufah. Both entries share the same selection. Choosing Uthmani or Indo-Pak switches to Ḥafṣ and saves the pair. Choosing Warsh in the reading picker opens its own script. The Mushaf script menu and catalog now offer only Uthmani and Indo-Pak.
- Verified with 21 browser tests covering selection, filtering, saved preferences and reading changes. Visually checked the picker at phone and desktop widths and confirmed both catalog editions in Chrome.

### Saktah in the Uthmani Mushaf

- A small blue sīn now marks brief pauses in Khalaf and Khallād from Ḥamzah and on the opening letters for Ibn Wardān and Ibn Jammāz from Abū Jaʿfar. The reader distinguishes pauses within a word from those before the next hamzah, preserves overlapping rules, and removes a duplicate highlight at 3:73. The single Riwayah font positions the sīn above existing marks independently of the sīn used for ṣād readings.
- Checked NQuran examples including 112:4, inspected Chrome renders and tested 20 page selections. Verified 6,430 marks across 12,080 reading and page combinations, checked 11,438 stored records read-only and tested all 1,768 distinct marked word forms in HarfBuzz. No production changes.

### Bilingual Mushaf reading selector

- The single-page and full-screen selectors group all 20 narrations by region and teacher, with transliterations and vowelled Arabic names. The current region opens automatically. A persistent funnel marks the filter, which accepts Arabic or Latin names with or without diacritics. Narrators are indented 16px under their teachers on both sides, keeping the two al-Dūrī results distinct. Verified the mobile and full-screen menus visually in Chrome.
- Selecting a narration or script saves the pair as the default for future Mushaf visits. Guests keep the choice on their device and signed-in readers use account preferences with a device copy. Explicit links override the default for that visit. Verified plain links, script switches, legacy URLs and simulated account restoration in Chrome.

### Mushaf notation, word explanations and default links

- Khalaf and Khallād from Ḥamzah now show the outlined taqlīl dot in 60 places, including eight where the previous explanation mentioned only sakt or assimilation. Checked NQuran examples and all 48 affected page selections in the local Chrome reader. The frontend change remains local.
- Reviewed 1,277 descriptive highlights. Added 621 Arabic explanations, removed 416 spelling-only highlights, restored two final kasrahs in al-Sūsī and corrected the filled dot in Warsh at 20:135. Kept 237 descriptive explanations pending stronger evidence. Updated 859 production page records after comparing the originals. Verified all 11,438 stored pages, all 12,080 reader selections, 11 targeted Chrome views and an unchanged repeat enrichment pass.
- Uthmani Mushaf links omit `script=uthmani`. Legacy links drop the default parameter in place. Links with an explicit narration and no script use Uthmani. Plain page links use the saved pair when available. Explicit Indo-Pak and Warsh links remain available. Verified scrolling, spreads, reloads, script switching and preserved URL parameters and fragments. All 18 browser checks, 18 Python tests, 12 reader and comparison tests and both TypeScript checks passed.

### Abū ʿAmr recitation dots

- Al-Sūsī and al-Dūrī ʿan Abī ʿAmr now show an outlined blue dot below for taqlīl and a filled dot for imālah in the shared Riwayah font. Warsh retains its filled dots. Checked al-Aʿlā and three unlabelled cases against NQuran scans in Chrome. The full reader check covered 12,080 page and reading combinations, matched 11,438 stored pages, and confirmed 593 outlined marks for al-Sūsī and 626 for al-Dūrī.

### Juz 28–30 Mushaf review

- Corrected 460 word entries on pages 542–604 and applied matching corrections across all 19 non-Ḥafṣ readings. The final production data differs in 3,656 word entries across 1,970 reading and page combinations. Changes include second-hamzah signs at 67:16–17 and 80:22, alif and hamzah boundaries at 10:16 and 75:1, joined hāʾs at 69:28–29, and spelling-only highlights. Preserved pronounced alifs in أَنَا at 37 positions after checking the connected reading.
- The local comparison service accepts the selected NQuran page when the hidden page field is missing. Verified page 590 for Isḥāq and Idrīs and tested rejection of incorrect editions, pages and strip order. No application code was deployed.
- Checked all 1,197 selections in Chrome against NQuran with automated checks on rendered words and image regions, plus visual inspection of selected lines on each page. Rechecked affected views after the corrections. Verified 11,438 production rows, 12,080 reader selections, 6,720 Islamweb pages and a repeat build. TypeScript, 17 Python tests and 12 reader and comparison tests passed.

### Word explanations and sampled Mushaf comparisons

- Added 69,302 Arabic explanations to existing highlights in the production database. The importer checks each reading against Ḥafṣ and follows adjacent words for assimilation, hamzah transfer and other connected readings. It excludes ambiguous attributions and distinguishes joining two verses from starting a verse. Run `python3 scripts/riwayah_explanations.py` after both text compilers and before import.
- Removed 1,096 pairs of spelling-only highlights in Qālūn and Warsh where the indexed assimilation rule agrees with Ḥafṣ. The local reader also ignores equivalent waṣlah, silent alif, dagger alif and tanwīn forms. No frontend deployment. The local check lists 3,271 imported highlights with descriptive fallback text using `scripts/check-riwayah-pages.ts --missing-rules`.
- Verified all 11,438 stored pages and reproduced the 19 prepared editions. Fourteen Python and eight reader tests passed. Checked 80 randomly selected pages across 19 readings in Chrome against NQuran scans, with automated image checks and targeted visual inspection. Rechecked the 146 affected selections. All 1,520 selections passed text, copy, highlight and explanation checks covering 194,085 rendered words. This sample does not establish the accuracy of every glyph.

### Study an ayah in the Mushaf

- Study opens the selected ayah in a centered, scrollable dialog with the Study page’s Arabic, translation, actions and available tabs. Previous and next stay in the dialog. Closing it keeps your Mushaf page and reading position. Verified in Chrome from the ayah number, caret menu and full-screen word details, including Qiraat Rules, navigation, Escape and the close button.

### Mushaf signs, highlights and verse endings

- Updated 1,927 word entries across 1,391 production pages. Added missing imālah, ishmām and eased hamzah signs, removed 75 unsupported highlights and consolidated repeated notes. Checked targeted NQuran crops, replayed the 6,720-page scan check and verified 11,438 stored pages. Confirmed Hishām 2:11, Ibn Dhakwān 2:10 and 3:33, and Ruways 36:19 in the public reader.
- Local comparison logic now ignores equivalent tanwīn placement with shaddah and describes madd, small wāw and small yāʾ as signs. All 12,080 selections passed checks for explanations, verse sequence and exact closing words against seven reference profiles. Eleven Python and eight reader tests passed. No application code was deployed.

### Middle-page Mushaf readings

- Corrected 136 word entries in 123 production rows across the 12 readings on pages 22–581. Corrections include Yaʿqūb’s يَشَآءُ at 12:76, the second ٱلنَّار in 32:20 for al-Dūrī ʿan al-Kisāʾī, case endings at 5:57 and 35:3, and the connecting vowel of tanwīn without changing the written case. The frontend, Draft labels and database edition IDs are unchanged.
- Added local checks for split, joined and shifted Islamweb word runs, alternate NQuran scans, source colors and exact rule decisions. Verified alignment across 6,720 page selections and replayed all 403 flags at 147 word references with none outstanding. Ten Python and eight reading tests passed. Verified 12,080 reader selections and 11,438 stored pages, then checked 12:76, 32:20, 35:3 and 36:19 in the public reader.

### Word-by-word Qira’at in Mushaf

- The “10” button opens only the word rules for the chosen page in single and dual views. Select a word under its ayah reference to see the same rules and admin Markdown edits as in Study and Translations. The reader no longer requests the separate page notes. Existing page data and edits are preserved.
- Checked all 6,236 ayahs against the 604 Mushaf pages. The client TypeScript check, seven Qira’at server tests and 12 Chrome tests passed, including both sides of a spread, three surahs on page 604 and simulated admin edits. Visually checked the single and dual layouts.

### Quran subsections and title corrections in 21 surahs

- Added 59 subsections to surahs 58–63, 65 and 66. All 119 ayat in these surahs now have a subsection. The second subsection of [Al-Mulk](/quran/67/1) begins at 67:6 so the introduction of Hell stays with its description.
- Corrected 21 English titles. [3:13](/quran/3/2/2) now identifies Badr, [3:75–76](/quran/3/5/4) distinguishes those who honor trusts from those who betray them, and [3:100–101](/quran/3/6/1) replaces the placeholder with the call to hold fast to God.
- Preserved all 181 existing heading IDs. Verified section and subsection coverage for 644 ayat, compared 2,272 verse records and 169 Mushaf mappings with the backup, and confirmed all 2,272 search records match production after updating 232.
- After refreshing production caches, matched all 240 headings across Study, contents and Mushaf. Checked all 42 affected section pages in Chrome and verified passage shading on Mushaf pages 542–604.

### Quran passage headings from An-Nisa to Al-Fath

- Revised the English outline for [Surah 4](/quran/4/1) through [Surah 48](/quran/48/1). Added 1,143 subsections and revised 709 existing titles. [4:59](/quran/4/8/1) now names the command to refer disputes to God and His Messenger. [9:25–29](/quran/9/3) now identifies the battle of Ḥunayn and access to the Sacred Mosque.
- Kept the 466 section numbers. The call to Moses now opens [26/2 at ayah 10](/quran/26/2), and the account of David opens [38/2 at ayah 17](/quran/38/2). Subsection numbers can change where a passage was divided.
- Verified that each of the 4,119 ayat belongs to one section and one subsection. Preserved all 925 existing heading IDs and compared verse text and notes with the backup. Checked all 4,337 search documents for surahs 3–49.
- Matched all 2,068 titles and ranges in the public Study, contents and Mushaf outlines against production. Checked 140 shading changes on 46 Mushaf pages and verified titles and ayat on 54 live links in Chrome, covering all 45 surahs.

### Passage headings for Al-Qalam, Al-Haqqah and Al-Maʿarij

- Revised the English titles and grouped the ayat into three sections and 14 subsections per surah in production. [Al-Qalam](/quran/68/1) keeps its section starts at 1, 17 and 34. [Al-Haqqah](/quran/69/1) keeps 1, 13 and 38. In [Al-Maʿarij](/quran/70/1), [19–35](/quran/70/2) now covers the qualities of those who pray, and [36–44](/quran/70/3) moves to section 3.
- Preserved all existing heading IDs and verified that each of the 148 ayat has one section and one subsection. Compared verse text and notes with the backup. Checked all 206 search documents for surahs 67–71, including the updated links from Surah 71 back to 70/3.
- Opened all 51 links in Chrome and checked their titles and ayat. Confirmed that Study, contents and Mushaf show the same outline and that the passage shading changes at all 42 subsection boundaries.

### Surah At-Taghabun passage headings

- Updated the English titles of [64:1–10](/quran/64/1) and [64:11–18](/quran/64/2) in production, keeping both passage links. Following Al-Baqarah’s outline, the first passage now has subsections for 1–4, 5–6, 7–8 and 9–10. The second has subsections for 11–13, 14–15 and 16–18.
- Verified that each ayah belongs to one passage and one subsection. Compared all 41 verse records in surahs 63–65 with the backup and checked that all 41 search documents match the database. After refreshing the production cache, opened all nine links in Chrome and confirmed the titles and ranges against the contents and Mushaf outlines. Checked the seven subsection starts on Mushaf pages 556–557.

### Quran Study passage organizer and integrity checks

- In admin edit mode, choose **Organize passages** from a surah, passage or subsection menu. Find a title or ayah, preview Arabic and English, edit titles and boundaries, split or merge ranges, change levels or move a subsection to another passage. Drag headings or use the arrows to reorder them. Reordering keeps each range’s length and the Quran’s verse order. Review the changes or undo them before saving.
- Switch to **Markdown** to edit or copy the surah as a simple list beside a searchable live preview. Write `- 1 Section title` and indent the passages below it. Only the starting ayah and English title appear in the list. Bold sections and indented passages show the hierarchy. Enter continues the list, Tab indents and Shift+Tab moves a line back. Select a preview heading to jump to its starting ayah.
- Ranges end automatically before the next start or at the end of the section or surah. The editor flags duplicate, misplaced and out-of-order starts and keeps the last valid preview visible. **Review changes** brings the list into the visual draft as one undoable change. Removing headings requires confirmation. Cancel returns to the previous draft.
- Editing several starts and English titles together preserves matching headings and their Arabic titles. Merging a subdivided section with an adjacent undivided section keeps the latter’s identity and attachments when it becomes a subsection. Removing it instead extends the nearest subsection without recreating the removed title.
- Both editors, inline edits, **Revise introduction** and **Reindex surah** check the edited surah and its immediate neighbors in one transaction. Each ayah belongs to one H2 and, where subdivided, one H3. The editor repairs recoverable boundaries, counts, numbering, verse links and Mushaf mappings, then checks the stored rows. It rejects ambiguous boundaries, stale drafts or generated revisions, unconfirmed removals and missing or duplicate source ayat. A link from outside the checked surahs blocks the change. Headings with attached content or activity stay protected, including when someone submits a like or reflection during a merge.
- Study reads the outline and adjacent surah links together. Study and contents follow heading numbers, including passages 2/10 and 10/2. Numeric subsection requests return the correct ayat across pages. Mushaf links open the selected heading. Juz and drawer links use the opening ayah in Tafsir and the containing passage in Study.
- After a structural edit, Study drops disconnected passages and stale loads, resets affected selections and points translations and playback at the new ranges. It cancels audio for obsolete ranges, including pending requests. Reader and download versions refresh after a save. Study and Translations hide standalone playback for the invocation at 1:0. If the range starts at 1:0 and includes numbered ayat, playback begins at 1:1.
- Meilisearch receives titles, ranges and previous and next links on targeted writes and rebuilds. The editor confirms the database save separately from index verification. A queued job checks both sides of each surah boundary, repairs missing, stale or duplicate documents and reads them back. It checks ownership before removing old copies, including those with obsolete URLs or incorrect categories. Partial reads, failed writes and concurrent edits trigger a retry. Full rebuilds verify the staged ayat and introduction articles, recheck concurrent changes and confirm the live generation before cleanup.
- Repaired ten production passage assignments at 7:103–108, 18:7–8 and 49:9–10. Verified the Quran text and notes against the backup. Checked all 6,237 Study records including 1:0, 621 H2s, 869 H3s, all 621 Mushaf page assignments and all 113 surah transitions in both directions. Compared Study, Mushaf and contents outlines for all 114 surahs and checked all 30 Juz and seven Manzil destinations.
- All 6,351 production search documents matched the database. Numbering all 114 Quran introduction articles once per batch reduced the measured time to prepare them from about 11 seconds to 0.8 seconds. Verified every article and URL separately against Meilisearch.
- Tested 109,015 accepted visual edits and 177 batches of title and boundary changes. All 109,192 comparisons with Markdown preserved coverage and matched heading identities. Verified saves and rollback on temporary MySQL tables. Tested stale drafts, trigger effects, conflicting verse links, concurrent edits and index recovery. Missing or overlapping Mushaf lines block a save before page mappings are replaced.
- Checked all 1,490 headings in 114 saved surahs with tabs, spaces and starts alone. Tested 569 boundary changes and repeated each with an English title change. Inspected the editor in Chrome at 320, 390, 850 and 1,440 px. Verified typing, indentation, validation, Undo, Cancel, removal confirmation, simulated saves, playback and navigation. Both TypeScript checks, 222 repository tests and 28 focused browser tests passed.

### Individual Islamic History passages

- [History 2174](/history:2174) and other numbered Islamic History links open one passage with compact bilingual breadcrumbs. The dock and arrow keys move between passages. The last breadcrumb opens the full reading page at the cited passage. Printing the current page prints just that passage.
- The canonical URL, social preview, structured data and recent updates use the numbered reference even with tracking or page-size parameters. The History sitemap adds all 6,993 passage URLs and retains the 2,076 existing reading pages across the three books. Ibn Hisham and YQ Sirah still open in context. Updated the reader and sitemap cache versions so older grouped History responses refresh.
- Checked the sitemap against all 9,692 references. Inspected 2174 in Chrome at 390 and 1,280 px, checked the production hostname on a local build, copied the sharing link and followed breadcrumbs into numbered sections and chapter passages. Both TypeScript checks, 169 unit tests and 11 focused browser tests passed in an isolated local build.

### Community saves and commentary translations

- Community draft saves skip public search updates. Publishing or withdrawing a post records the search update in the same transaction as the post. The editor can confirm the save while the existing worker updates search, retries failures and clears results cached during indexing. Search visibility can briefly lag publication.
- Translating an already readable commentary or introduction refreshes its text without clearing navigation across unrelated books. Adding or removing the last readable text still refreshes navigation. Edits without a before-and-after check keep the broader refresh.
- Tested private drafts, a stalled publication, recovery after a simulated search failure and a withdrawal before retry. SQLite tests verified that edited text refreshes while unrelated commentary pages and sequences stay warm. Checked introduction links and navigation changes and ran the server TypeScript check.

### Quran Study passage sharing

- Share now sits last in the passage toolbar, after Reflections. It matches the other icons in size and alignment and has a 44 × 44 px tap target. It shares the full passage in the selected translation, while the Share button above still uses the selected ayah or range.
- Inspected the toolbar in Chrome at 320, 390 and 1,280 px and measured all five icons on the same centerline. The client TypeScript check and three sharing tests passed in an isolated local copy, including checks for button order, icon size, separate ayah and passage links, and keyboard focus after closing Share.

### Quran Dictionary counts and root letters

- The word page and lookup dialog show the root as separate right-to-left letters in a blue pill, such as ك ب ر. The Quranic Arabic Corpus supplies the root for the selected reading. This reconciles 35 differences with imported roots while preserving source definitions.
- Six entries counted extra lookup spellings as forms. Only spellings attested in numbered āyāt now count. For example, أحيا has 24 forms, 51 occurrences, 28 surahs and 47 distinct āyāt. The reader and MCP share numeric counts, and the dictionary cache version has been updated.
- Extended `npm run check:dictionary` to verify roots, forms, occurrence positions, surahs, distinct āyāt and first and last references. Checked all 5,244 pages and 77,429 numbered positions, plus the 361 يا prefix matches. Inspected the blue pill on desktop and phone layouts in Chrome. Both TypeScript checks, 46 unit tests and 38 browser tests passed.

### Quran Dictionary word parts

- Corpus analysis on the word page and in the lookup dialog now places **Word parts** immediately after **Part of speech**. Prefixes, stems and suffixes use the same Arabic size as Lemma and Stem. On phones the breakdown spans the full width above those fields. A dash marks rows without attached forms.
- The root stays in the word header. The table groups rows by their displayed analysis and no longer repeats the root. The underlying corpus data is unchanged.
- Compared all 5,243 corpus groups and verified that the table retains all 13,681 analyses and 13,062 attached forms. Inspected the page and lookup dialog in Chrome at widths from 320 to 1,260 px, including كبّر, rows without affixes in مالك and a five-part form of أنفق. Both TypeScript checks, 46 unit tests and 37 Chrome tests passed.

### Quran Dictionary verb URLs with shadda

- [وظللنا](/quran/dictionary/وظللنا) now redirects to [ظلّل](/quran/dictionary/ظلّل) with both occurrences at 2:57 and 7:160. The noun ظُلَل still opens ظلة. The reader, search, word dialogs and MCP use the same canonical links. The original Quran form and English gloss stay together on the page.
- Updated 81 Form II and Form V verb URLs covering 436 word positions. The corpus lemma must have a distinct spelling with shadda, agree with the root and grammar, and lack a matching standalone form in its group. Ambiguous names retain their existing routes. Updated the dictionary cache revision so cached lookups pick up the new links.
- Verified all 81 HTTP redirects, canonical tags and matching entry data. Inspected the page and 2:57 dialog in Chrome, checked search and MCP, and tested an isolated edit through the new URL. All 77,429 corpus positions still resolve across 5,244 pages. Both TypeScript checks, 46 unit tests and 40 browser tests passed.

### Inline Quran Dictionary editing

- Administrators in Edit mode can use the same pencils as Hadith on word pages and in lookup dialogs. Editable fields include the Arabic headword, English gloss, definitions, morphology, commentary, scholarly views and attributions, benefits and context meanings. Corpus analysis, counts, linked context references and Quran text remain read-only.
- The first save creates `quran_dictionary_edits`. Corrections are stored separately from imports by canonical page, grammatical sense and source form. The reader refreshes in place, and the index, search and MCP lookups use the corrections. A conflicting save preserves the draft for review.
- Inspected desktop and mobile Chrome and tested save, cancel, conflicts and refresh with intercepted admin requests. Verified anonymous access was denied. Tested inserts, updates, stale saves and separate forms and senses in a temporary MySQL table. Both TypeScript checks, 45 unit tests and 39 browser tests passed. Checked all 5,244 page identifiers and all 77,429 numbered corpus positions.

### Quran Dictionary and EPUB reader guides

- [About](/about) now introduces Quran word lookups and EPUB reading. [Help](/help) links to two new guides. The [Quran Dictionary guide](/help/dictionary) follows استغنى from Quran 64:6 through its root, grammar and four ayat. The [EPUB reader guide](/help/epub) explains how to read online, download a file, turn pages, adjust the text and return to bookmarks saved in this browser.
- Inspected all four pages in Chrome at 390 and 1280 px. Checked desktop and mobile topic navigation, both sitemap entries after refreshing the public sitemap cache version, the four highlighted ayat and the source link. Opened and downloaded Nawawi’s Forty, turned a page and verified its bookmark after reloading. Both TypeScript checks passed.

### Quran Dictionary morphology

- The Morphology section keeps التحليل الصرفي as its heading. Each analysis now starts with the Arabic word itself, including all forms on merged entries. Existing lookups and new imports strip only the leading source label.
- Verified all 14,820 nonempty analyses in both the local import and the published data. The rest of each analysis was unchanged. Checked all 11 analyses for جنة in Chrome on the word page and in the جنات lookup from 2:25. The server TypeScript check and 41 dictionary tests passed.

### Stable Quran Dictionary search

- The dictionary reserves scrollbar space so the page and mini search stay the same width as results change. The footer stays below the viewport during searches, even while loading or when there are no matches. Starting a search partway through an entry brings the first results into view without moving the search field.
- Reproduced a 15 px sideways jump in Chrome with visible scrollbars. Checked desktop and mobile frames while typing and clearing, and tested delayed responses from the top of the page and 1,500 px down. The reader TypeScript check and all 31 dictionary browser tests passed.

### Quran Dictionary navigation and counts

- Choosing a search result for the open entry clears the mini search and reveals the word again, including when بالله points to الله. Following a reference to the current āyah from the lookup dialog closes it and restores focus to the original word. The selected tab and the expand link now agree while a new sense loads.
- The entry for يا now reports 361 occurrences across 59 surahs. Its Āyāt list keeps one card per distinct āyah, for 358 cards. Counts come from the existing corpus positions.
- Checked desktop and mobile Chrome, including keyboard selection, references in the text and on āyah cards, and a delayed noun lookup for وهن. The coverage check verified 14,917 spellings, 5,244 canonical pages and all 77,429 numbered word positions. Both TypeScript checks, 40 dictionary unit tests and 35 dictionary and Quran contents browser tests passed.

### Quran Dictionary section spacing

- Removed the extra divider and bottom padding after the final Corpus analysis row. Verified in Chrome on the وهن verb page and in the lookup dialog that row separators remain and only one line appears above Linguistic Meaning.

### Quran Dictionary part-of-speech tabs

- Word pages and lookup dialogs now use the Quran contents tabs with the same spacing, type and active underline. Arrow keys switch senses and keep focus on the selected tab. Each sense retains its own URL on the word page. In the dialog, switching senses keeps the reader on the current āyah.
- Compared the rendered styles against the Quran contents page in Chrome, checked keyboard navigation in both views and confirmed that the five tabs for من wrap without horizontal overflow at 390 px. The reader TypeScript check and all 33 dictionary and Quran contents browser tests passed.

### Canonical Quran Dictionary URLs

- The dictionary index and word pages now publish an absolute canonical link in the HTML. The link uses the same destination as the reader’s redirect, keeps grammatical sense paths and omits query parameters and fragments. It follows navigation between entries and the index.
- Verified that all 14,917 indexed spellings resolve to one of 5,244 valid canonical URLs. All ten alternate spellings of الله returned permanent redirects to الله. Checked بالله by direct URL, search, internal navigation and modal expansion in Chrome. Verified the server-rendered link, index navigation and part-of-speech tabs in two consecutive browser runs. The reader TypeScript check passed.

### Quran Dictionary corpus analysis

- The word page and lookup modal show one row per grammatical analysis. Attached forms appear together under the part of speech. Distinct cases, stems and vowels remain separate. The table no longer includes the Āyah column, occurrence labels or an inline source link. [Sources and credits](/credits) retains the Quranic Arabic Corpus attribution. The Āyāt section and underlying corpus records are unchanged.
- Checked all 5,243 numbered corpus groups for duplicate rows and preserved occurrence counts. Grouping reduced the display from 19,690 to 13,681 rows across the dictionary. Inspected the page and modal in Chrome at 390 and 1,260 pixels, including three cases for جهنم and one analysis for استغنى. Verified the Credits link. Both TypeScript checks, 40 unit tests and 25 dictionary browser tests passed. The five-word lookup test also passed three consecutive runs after waiting for each modal to finish closing.

### Complete dictionary āyah lists

- Both استغنى and واستغنى show the same four highlighted āyāt, including At-Taghābun 64:6 and Al-Layl 92:8. An older local API was still serving separate spellings. `npm run dev` now reloads the API when its source changes. During a restart the development reader retries refused local GET connections for up to five seconds. Verified that a request made while the API was restarting returned 64:6 and the reader stayed running.
- Linked eight supplementary spellings and Maʿānī components to their existing corpus entries, retaining distinct definitions and context without duplicating occurrences. The separate يا entry now highlights the 361 tagged vocative prefixes across 358 āyāt. Refreshed the dictionary cache version. No source records changed.
- Added `npm run check:dictionary` and documented it in the README. Verified all 14,917 indexed spellings, 5,244 canonical pages, 6,236 āyāt, 77,429 numbered word positions and 69,893 āyah cards, including the separate prefix cards. Checked position counts in Uthmani, Indo-Pak and Warsh. Inspected the corrected localhost page and all nine supplementary lookups in Chrome. Both TypeScript checks, 38 server tests and 24 dictionary browser tests passed.

### Istiʿādhah dictionary links

- All five words in the istiʿādhah at 1:0 now have saved links to existing Quran spellings. The mapping script checks these links on subsequent imports. The reader matches the lemma and part of speech, so مِنَ opens the preposition and الرَّجِيمِ opens the adjective. Refreshed the dictionary cache version. No new entries, numbered āyāt or occurrences are added.
- Compared all 77,434 mappings with the backup and verified that only the five missing links changed. Checked all five destinations in Study, āyah word data and the chapter corpus, opened each lookup in Chrome and inspected the preposition tab. Both TypeScript checks and 38 dictionary tests passed.

### Quran Dictionary lookups

- Dictionary rows use the global search highlight on hover or keyboard focus. The full row opens the entry, including the space between languages in the index, word search and general search results.
- Word and root lookups accept alif, waw and ya with or without hamzah. Exact and vocalized matches retain priority. Quick suggestions, full results and MCP lookups preserve distinct readings when spellings overlap. The alphabetical index retains its separate hamzah and alif groups.
- At 37:130, إل ياسين has one tooltip, one āyah highlight and one dictionary form under إلياس. The reader combines the imported notes and Maʿānī reference, corrects the truncated corpus display and accepts the old links and joined spelling. Study, Tafsir, translations, Qira’at labels and the Mushaf keep the complete name. Updated dictionary and Warsh cache versions. Original texts and imports are unchanged.
- Verified all 77,429 numbered corpus links and 3,326 spellings across 3,077 unique matches and 122 ambiguous groups. Checked seven lookup aliases through MCP. Both TypeScript checks, 37 server tests and 21 Chrome tests passed. Inspected desktop and mobile Chrome layouts and checked Uthmani, Indo-Pak and Warsh lookups.

### Inline Qira’at editing

- In Edit mode, admins can use the site’s inline Markdown editor on the selected word in Qiraat Rules in Study and Translations, or on the page notes opened with “10” in single and dual Mushaf views. Readers see the formatted text. Word labels and page credits stay separate from the editable note.
- MySQL stores corrections in `quran_qiraat_edits` by word or page, preserving the original imports. Saving refreshes the relevant page or all cached ranges containing the ayah. A conflicting edit leaves the draft open.
- Verified all 29,673 word identifiers and 604 page mappings. Both TypeScript checks, 27 server tests and 11 Chrome tests passed. Visually checked all four views and tested permissions, stale drafts and cached responses with simulated accounts, a temporary MySQL table and an isolated reader cache.

### Study an ayah from the Mushaf

- Choosing Study from an ayah’s menu opens that ayah at the top of the Study reader, just below the reading controls. Study by ayah in Word details uses the same positioning, including in full screen. Translations and Tafsir still open their own dialogs.
- Visually checked Quran 2:137 in mobile and desktop Chrome. The client TypeScript check and 11 browser tests passed, covering the ayah number, keyboard navigation from the caret menu, full-screen Word details, the next ayah, dialogs, mode changes and passage scrolling.

### Sources and credits

- Adnan Mukhtar and IslamDB share one contributor entry and the same inline credit for Easy Tajwid, hadith notes, the Hadith Index and report links in two compilations.
- Open [Sources and credits](/credits) from the footer or book details. Five subjects group 17 content types, including translations, tafsir, Qira’at, hadith commentary and lecture transcripts. Each entry names the sources for that material. Credits and Help keep the selected topic highlighted when two sections share the same scroll position at the bottom of the page.
- The reader and catalog share an inline credit beneath each description. Credits distinguish the text from contributions such as chapter headings, grades and introductions. Books without a confirmed source show “Digital source under review.” Existing descriptions are unchanged.
- Reserved the credits route, added it to page suggestions and the sitemap, and refreshed the footer and sitemap cache versions. The [source inventory](docs/CONTENT_SOURCES.md) covers 159 distinct entries across six shelves, with 74 sourced, 20 partially attributed and 65 open. The displayed Ibn Khuzaymah link uses HDITH book 11.
- Verified catalog coverage, the footer and sitemap, and compared 126 nonempty passages with QuranEnc. After regrouping, checked all 27 contributors and confirmed that all 94 existing book attributions and their links stayed unchanged. The client TypeScript check and 11 Chrome tests passed. Visually inspected the page, section navigation, book details and inline credits at 390 and 1240 pixels.

### Mushaf Qira’at notes

- Select the regular-weight “10” button on a single Mushaf page or either page of a spread to open its Arabic Qira’at notes in a centered, scrollable dialog. The reader loads one page on demand and preserves the original farsh and usul text. The title فرش القراءات العشر من طريق الشاطبية والدرة, author and PDF page number appear as plain text without external links.
- Narrow spreads keep the toolbar clear of the first line of Quran text. Translation and reciter pickers stay within their icons so adjacent buttons remain clickable.
- Verified all 604 page responses against the supplied JSON and PDF page mapping (9–612). Both TypeScript checks, 26 Quran tests and seven Chrome tests passed. Visually checked mobile and desktop layouts, both sides of the spread and narrow-screen alignment.

### Quran Qira’at

- Ayah heroes show available tools as segmented tabs with icons, ordered Similar ayat, Mutashabihat, Qiraat Audio and Qiraat Rules. Study retains match counts. Study and Translations open audio and scripts inline, and switching tabs stops playback. Select a word in Rules to see Arabic readings, connection rules and any explanation without a visible source link. Missing labels use the source word number. The imported SurahQuran readings require no upstream API at reading time. Verified all 6,236 ayat across 662 pages, 29,673 distinct word positions in 5,956 ayat, range and empty API responses, and word switching on 104:9 in Chrome at desktop and mobile widths, including with SurahQuran blocked in the browser. Both TypeScript checks and 22 Quran dictionary tests passed. Verified the desktop and mobile layouts on 2:3 and passed all three recitations browser tests covering inline loading, tab order, icons and keyboard navigation.

### Reader scrolling

- Hadith and book chapters, Quran Study, and Tafsir now stop at the page you opened when you scroll up. Scrolling down still loads more content, and the existing Previous controls open earlier pages. This prevents earlier content from shifting your reading position.
- Verified with the client TypeScript check, eight Chrome tests covering scroll boundaries, touch gestures, forward loading and manual navigation, and mobile-width visual checks in all three readers.

### Ayah recitations

- Single-ayah Study and Translations heroes now open a Recitations dialog with expanded Arabic scripts, bilingual transmission names and individual play/pause controls. Scripts and audio come from NQuran. The reader uses each transmission’s own numbering, queues split recordings and stops playback when switching or closing. Verified all 21 audio responses for 2:3, inspected desktop and mobile Chrome layouts, tested playback, pause, switching and close, and confirmed Warsh 253 continued into 254 for 2:255. Parser tests cover mismatched references and missing segments.

### English text

- The reader displays the Arabic article as lowercase `al-` in rendered text and dynamically loaded labels. Settings, notebook examples and the canonical hadith outline use the same spelling. Verified server rendering, preservation of links and editable source, and dynamic dialog labels with Playwright.

### Community reflections

- Community reflections and reposts on commentary now show the chapter topic above the book, hadith number and commentator when available. Both links open the saved reader page at its passage anchor. Inspected the mobile card and both links in Chrome, verified the feed query for item 66790 against Adil Salahi’s commentary on al-Adab al-Mufrad 660, confirmed the live page and anchor, and tested commentary, hadith and blog links.

### Quran navigation

- The Read & study menu now starts with All Books, Hadith, Quran and Study by passage. The renamed Study link keeps the current passage when switching from Tafsir. Verified the menu order and Hadith destination in desktop and mobile Chrome. Four Playwright checks passed, including opening Quran Dictionary and following al-Baqarah 2:143 from Tafsir to Study.
- The Go to bookmark row above the navigation tabs opens the saved Mushaf page. It refreshes when the drawer opens and stays hidden without a saved page. Verified changes, removal and navigation in Playwright and inspected desktop and mobile layouts in Chrome.
- The Surah tab now has an info icon beside each English name. It opens the surah introduction while the name still opens the passage. Verified all 114 article URLs in Chrome, inspected desktop and mobile layouts, and checked search and both destinations with al-Baqarah.

### Markdown

- Use `{text}{blue}` or `{text}{#ff0000}` on one line in notes, Community posts, articles and reader text. Named colors and three- or six-digit RGB values stay exact across themes. The live editor, Markdown guide and Markdown passages in EPUB exports support the syntax. Plain-text excerpts, search and shares keep the words without the color markers. Tafsir, Community media previews and the built-in EPUB reader retain the selected color, including on nested links. Verified the guide, editor and reading views in Chromium with sample content, including an EPUB fixture. Both type checks, nine server tests and two Playwright tests passed.

### Quran Dictionary

- Switching from Translations to Tafsir on an āyah card now opens Mokhtasar for the same āyah if the saved book was Maʿānī, the dictionary or another withdrawn work. Temporary errors keep the selected book for Retry. Verified recovery on the word page and inside a lookup, switching to Ibn Kathir, and retrying Tabari after a simulated outage. Eight desktop and mobile browser tests passed.
- Word lookups in Mushaf, Study and Tafsir now group Open full page and Close at the top right, matching the Translations dialog. Hover or tap a word in a Tafsir heading āyah to see its meaning and open the dictionary. The reference and āyah ending still open Study. Verified with 18 Chrome tests covering desktop, touch, keyboard, script changes and scrolling. A delayed word request left all eight āyāt of 77:8–15 readable and closing the lookup returned focus to the word in 77:11.
- Word pages now show the vocalized Arabic word and its short English meaning in the browser title, followed by “Quran Dictionary · Quran Unlocked”. When no meaning is available, the title omits it. Verified the initial HTML, Chrome tab titles, search, back navigation and the unchanged dictionary index title.
- Āyāt cards on word pages and in lookup dialogs now credit the translator inline. If a preferred English translation is unavailable, the card uses Khattab when available. Translations beside the reference opens the Study dialog with every available translation, including those hidden in Study settings. Verified all 22 translations for Ṭā Hā 20:24, chapter navigation, preferred and fallback credits, and focus returning to the same card in desktop and mobile Chrome.
- English meanings in the alphabetical index now use lowercase with normal letter spacing. Search results keep their original capitalization. Verified the first 60 entries and a صراط search in desktop and mobile Chrome. Both Playwright grid tests passed.
- The short English gloss now appears to the left of the Arabic headword on word pages and in lookup dialogs, at about 24 px on desktop. The Arabic Meaning fills the section until a full English definition is available. Only a translated definition enables the language controls. Checked يُحْيِيكُمْ at 320, 390 and 1240 px, tested a sample translated definition and verified long glosses. All 14 dictionary and Mushaf browser checks passed.

- Find Quran Dictionary under Books → Tafsir → Language or immediately after Tafsir in the Read & study menu. The bilingual virtual book opens /quran/dictionary from the catalog, rail and book details. The menu highlights it on both the index and word pages. The dictionary stays out of āyah commentary pickers and EPUB suggestions. Refreshed the catalog cache version and verified the served menu, book metadata, filtering, links and navigation on desktop and mobile. Nine browser tests passed.

- Browse /quran/dictionary by Arabic letter below the search box. The bilingual grid loads 60 words at a time and continues into the next letter. The alphabet stays in view and highlights the current letter. Hamzah (ء) comes first and includes أ، إ and آ. Alif (ا) follows with ا and ٱ. Back returns to the start of the opened word’s letter. Four Maʿānī components (يا، أسفى، ويلتنا، ويلنا) now have short English glosses drawn from their combined corpus phrases. Checked all 29 letter jumps and 14,922 unique entries across 249 batches. Verified scrolling from ء to ا and returning from آباء in Chrome. Verified scrolling, search, Back and lookup dialogs in desktop and mobile Chrome. All 30 dictionary and search unit tests and 10 browser tests passed.

- Hovering over a word translation or its info icon in Study and Mushaf now gives the browser hint “View word details”. Verified the native title on both targets in Chrome and confirmed that the accessible label still includes the translation. All eight word lookup browser tests passed.

- Moving the pointer from a Quran word to its translation keeps the popup open across the gap, even when another line sits behind it. Briefly crossing a neighboring word no longer replaces the active popup immediately. Verified on 3:23 at four widths that clicking “turns away” or the info icon opens يتولى. Eight browser tests passed, including touch, keyboard, Warsh and full-screen Mushaf lookup.

- Āyah cards on the dictionary page and in the lookup dialog now show a smaller reference at the top right. Verified in Chromium at 390 px and 1240 px that البقرة ٢:١٠١ aligns with the Arabic text and still links to `/quran:2:101` on both surfaces.

- Word lookup uses the shared dialog heading with a circular close button and a link to the full word page. The heading stays visible while the body scrolls and loads more āyāt. Closing returns focus to the selected word. The dictionary and Share dialogs share the same arrow-key handling, so the Mushaf stays on its page. Community, Share and dictionary dialogs use the same backdrop hit test. Inspected desktop and mobile views in Chromium and checked keyboard navigation, closing, scrolling, and opening the full page.
- Vocalized lookups now prefer unambiguous Quran spellings, preserving the distinction between مَٰلِكِ and ملك. Search ranks direct word matches ahead of incidental mentions and respects book filters and full-screen Mushaf navigation. Word tooltips and verse highlights now share the script alignment rules. Verified the reader API, verse highlights, results and MCP with مَٰلِكِ and كِتَٰبٌ, the Bukhari search filter, and a Warsh lookup at 57:24.
- The importer now aligns joined words, including vocatives, before mapping the rest of each āyah. Repaired 367 previously unaligned āyāt across the 6,236-āyah corpus and refreshed the affected cache versions. Backed up the local corpus and the database mappings, corrected 579 dictionary links, and checked all 77,429 positions. Verified both occurrences of بأسمائهم in 2:33. For an existing local import, inspect with `node --import tsx scripts/align-quran-corpus.mjs` and add `--apply` to repair it from the saved plain text. Check database differences with `node --import tsx scripts/map-quran-corpus.mjs --check` and use `--expect-changes N` to apply the reviewed count.

- Tap anywhere on a Quran word translation, including the Hadith-style info icon, to open dictionary details. Full-screen Mushaf now keeps the popup inside its active dialog, mobile taps no longer dismiss it before lookup, and Practice uses the mapped dictionary spelling. Verified the translation, icon and padding in Chromium on desktop and touch layouts. Regression tests open نصارى on page 21 and confirm closing the dictionary preserves the reader page.

- Global and Quran search results now link to dictionary entries matching Arabic words, roots, English glosses, definitions, morphology, contextual meanings and scholarly notes. New import checkpoints refresh search results automatically. Verified both result pages and their links to طغى in Chromium, checked definition and English searches, pagination and Hadith-only filtering through the local API.
- MCP clients can call `lookup_quran_word` with an Arabic spelling or English gloss. Exact entries include explanations, statistics where available and paginated word occurrences with English meanings and āyah links. Other queries return candidate words. Verified discovery, vocalized طَغَى, English candidates, pagination, empty results and invalid arguments through local MCP. All 30 focused tests and the server TypeScript check passed.

- Dictionary language toggles now match Hadith and Quran Study on the page and in the lookup dialog. Compared label sizes, icon color, 20 px eyes and 44 px click areas in Chromium and verified that each column hides and restores. Both browser tests and all 14 dictionary unit tests passed.

- In context and Scholarly views now use 6 px between bullets. Verified the gap in Chromium on the desktop dictionary page and mobile lookup, with unchanged line spacing within each item.

- In context now sits immediately before Āyāt on the word page, in the right rail and in the lookup dialog. The external source footer is gone and the detail API omits the source URL. Verified the desktop and mobile layouts, rail order and detail response. Both browser tests, all 14 dictionary unit tests and both TypeScript checks passed.

- Mini search keeps its height while typing and preserves focus and loaded āyāt when cleared. Quranic Meaning uses the standard paragraph style without a bullet on the word page and in the lookup dialog. Verified keyboard deletion, continued typing and the clear button in desktop and mobile Playwright tests. Inspected طغى on desktop and الرحيم in the mobile dialog. All 14 dictionary unit tests and the client type check passed.

- Dictionary imports now format identifiable āyah citations as البقرة ٢:٢٥٥. Run `node --import tsx scripts/import-quran-dictionary.mjs --backfill-references` to update saved entries locally. Checked quotations against 8:15 and 15:83 to correct two invalid source citations. Repeating the backfill across 4,000 entries produced no further edits. Bare numbers without an identifiable surah stay unchanged. Verified 14 dictionary tests and both TypeScript checks.

- Operators can use `node --import tsx scripts/import-quran-dictionary.mjs --words طغى` to fill individual detail files while the bulk import continues. The command leaves the bulk index untouched and uses process-specific temporary files. Imported طغى, طغيانا and طغوا locally, verified all nine sections and six occurrences for طغى in Chromium, and confirmed a repeat run reused the saved entries. All 12 dictionary tests passed.

- Word pages use the Hadith detail rail’s muted label above a compact search field with a magnifying glass. Section links follow the search field directly. The word and root remain in the main header. Mobile search uses the same icon. Verified the simplified rail and section navigation on العالمين. Verified the 34 px field height against /books, compared the rail with /bukhari:1, and tested typing and clearing on desktop and mobile. All 12 dictionary tests and the client type check passed.

- Arabic dictionary explanations now match the Hadith reader’s Kitab size and line spacing. Single-language sections use the full content width. Verified computed typography and column widths in Chromium on the desktop page and desktop and mobile lookup dialogs, including both language toggles. All 12 dictionary tests passed.

- Dictionary pages and lookup dialogs show a larger right-aligned DigitalKhatt headword with extra space above soft Midnight pills for the root, occurrences and surah count. The word page title aligns with the desktop rail, which now holds the search field above the section links. Mobile and landing-page search stay above the content. English and Arabic controls sit at opposite ends below the pills. Linguistic Meaning now has its own paragraph section and Quranic Meaning keeps the source explanations. Both have dedicated page navigation links. Verified الله in Chromium on the desktop page and mobile dialog, including the rendered font, both toggles and desktop section links. Verified الرحيم and search focus, clearing and صراط matching الصراط at desktop and mobile widths. All 12 dictionary tests and the client TypeScript check passed.

- In context (حسب السياق) now matches Scholarly views with one solid bullet per meaning and smaller inline āyah links and occurrence counts. Verified both meanings of الصراط on the desktop page and in the mobile modal. Checked 4,330 imported meanings for text preservation.

- Scholarly views (من أقوال أهل العلم) and Benefit (فائدة) now have separate headings on dictionary pages and in word lookups. Available sections appear in the right rail. Each scholarly quotation has a solid bullet on the right and a smaller, muted attribution underneath. Verified rail navigation for إنما, four bullets with matching attributions on the الصراط desktop page and in the mobile modal, and the omission of empty sections for إن. Checked 4,454 quotations against the original imported text. Verified that In context, Commentary and Scholarly views use regular 16 px bullets on desktop and in the mobile modal while preserving the Arabic text size.

- Dictionary entries use the Hadith detail right rail. The active section follows scrolling. Count pills show contexts, commentary blocks and distinct ayat. Verified section links, scrolling, switching words, the mobile layout and the shared navigation on Bukhari 1.

- The dictionary page and lookup modal now show complete Arabic ayat and English translations in the same cards as Similar ayat. The Āyāt section highlights each matching word and automatically loads five more as the reader scrolls. A loading message appears while fetching. Failed requests retain the previous āyāt and offer a retry. Verified the last batch on طغى, three batches in the mobile lookup and recovery from a simulated error. The reader uses the preferred English translation or Khattab by default. For a lookup of a word absent from the Warsh reading at 40:26 or 57:24, the card uses the corpus reading. Verified desktop and mobile views of الصراط, loading all six matches, both Khattab and Saheeh International, and token counts for all 6,236 ayat in three scripts. Rechecked the Similar ayat match from 6:29 to 23:37.

- Search words and roots at `/quran/dictionary`. Matches include text anywhere in the word, with exact matches first. Each entry has its own path, such as `/quran/dictionary/الصراط`. Open the same sections from the word tooltip or follow a single-word suggestion in global search. English glosses appear alongside Arabic definitions with the reader’s language controls.
- Run `node --import tsx scripts/import-quran-dictionary.mjs` to build or resume the local dictionary import in `var/dictionary`. The reader can use corpus glosses and verse references while source entries are pending. The importer records verses with different token counts in `unaligned.json` and writes unresolved spellings at the end of a run.
- Moved the imported [Maʿānī glossary](https://e-quran.com/indx-word.html) into **In context (حسب السياق)**. Each phrase and meaning includes inline links to all its distinct āyāt. Checked all 8,932 word associations for working reference mappings, including 60 entries with repeated meanings. Verified navigation to 79:17 from طغى. Verified all 5,972 pairs from 3,659 passages across 114 surahs against the backup and checked every dictionary association. Removed the standalone tafsir and verified that the catalog, settings and search index no longer list it.
- English corpus records now include a dictionary key and entry URL. Dictionary entries retain each English gloss with its surah, ayah and word position. Study and Mushaf lookups use the mapped word. Run `node --import tsx scripts/map-quran-corpus.mjs` after generating the local corpus and before serving the updated API. Verified all 77,429 reverse lookups and refreshed the affected reader cache versions.
- Verified local lookups across 77,429 corpus tokens, normalization and ranking tests, desktop and mobile browser checks, including صراط matching الصراط, pagination, single-word suggestions, tooltip lookup, keyboard dismissal and language switching. Full dictionary coverage remains under review while the import runs.

### Virtual hadith references

- Restored [Riyad 86](/riyad:86), [Riyad 173](/riyad:173), [Ibn Rajab 1](/ibnrajab50:1) and [Ibn Rajab 46](/ibnrajab50:46). Riyad 134, 180, 190 and 268 now have separate **a** and **b** links for their two sources. Later chapter introductions link back to 66, 111 and 142. Reconciled 24 unlinked rows, preserved all eight Arabic passages, corrected chapter counts and retained the notes and commentary links. Verified the Riyad numbering against the al-Faḥl EPUB, checked all 3,004 entries in reader snapshots, JSON, EPUB and published sitemaps, and passed 53 public search, navigation and citation checks. All 33,409 linked virtual entries and their bilingual note fields matched MySQL. Refreshed the affected search documents, including 14 outstanding sharh edits, without a full rebuild.

  Admin edits now check for a duplicate number within the collection and normalize Arabic digits. Inserting a variant skips occupied letters or numbered parts without creating references such as `139a2`. Number edits preserve source memberships, keep the printed number independent of the sort key and refresh the reader after saving. Verified collisions, variant numbering, membership preservation and sort edits with regression tests. The server type check and all 111 tests passed.

### Navigation

- **All Books** now appears above Quran under Read & study in the left menu and opens the book catalog. The menu highlights All Books for catalog tabs without a dedicated link. Verified placement, navigation, menu dismissal and the change from Tafsir to All Books highlighting in Chrome at 390 and 1440 pixels.

### Quran introductions

- **Surah Intros** now shows the same Makki and Madani outline icons as Juz/Siparas, Surahs and Manzils. Compared all 114 classifications with the Surahs tab, checked icon size, color and spacing on desktop and mobile, and tested Quran, translation and tafsir contents.

- **Study** beside each surah name opens its first passage in Quran Study. Verified all 114 destinations, inspected desktop and mobile layouts, and passed the reader type check and 10 browser tests covering navigation and language controls.

- **Surah Intros** lists the Quran’s 114 numbered book introduction articles in the Quran, translation and tafsir contents. Each link opens the standard book reader at `/quran/introduction/{number}`. The chapter starts at `/quran/introduction`. Switching to Surah Intros keeps the page in place because the contents response now includes the article titles. Verified repeated tab switches at the same scroll position without a separate book request, including the first click. The articles combine the Arabic overview, outline and revelation reports from three e-Quran sources per surah. Removed 672 external source links and updated the importer to omit them. Inclusion does not establish a report’s authenticity. The importer stores the articles in the Quran’s own TOC and leaves the study index starting at Surah 1. Verified all 114 stored and rendered articles contain no e-Quran links and retain their text and titles, checked desktop and mobile rendering, and passed both TypeScript checks and 11 browser tests covering the three contents views, numbered routes and existing book navigation.

### Canonical heading checks

- Fixed a test that still expected 2,735 headings in Topical Musnad Ahmad. It now checks all 2,814 headings, including the 79 restored since the original mapping, and verifies the assignments to “Kind treatment of animals” and “41. Surat Fussilat”. Count and duplicate errors now name the collection. The read-only canonical audit passed for all 25 collections, and all 107 tests passed.

### Riyad al-Salihin

- Corrected the numbering of [Riyad 139](/riyad:139a) and [Riyad 264](/riyad:264a). The reader keeps **a** and **b** for the two wordings given under each number on pages 65 and 107 of the al-Faḥl edition. Removed two empty 139a1 entries and the 264b1 duplicate of 264a, corrected both chapter counts and removed the stale search result. Autocomplete now relies on an exact index match for numbers with digits after a variant letter.

  Verified the Arabic against the EPUB, compared all 2,937 surviving collection entries and six commentary links with the backup, and matched the 2,915 published entries across JSON and EPUB. Checked the live sitemap, navigation, source links, search suggestions and both retired URLs. The build and all 24 search tests passed.

- Added [Taṭrīz Riyāḍ al-Ṣāliḥīn](/sharh/riyad-tatriz) by Fayṣal Āl Mubārak. The Arabic commentary retains the EPUB’s printed numbers. Verified all 1,896 report passages and 392 introductory and heading passages against the parsed text and checked their database links. The EPUB repeats Riyad 157 and has no separate numbered passage for Riyad 855.

### Arabic honorifics in imported notes and hadiths

- Shortened 103,770 honorifics across 20,099 entries in Bulugh al-Maram, Topical Musnad Ahmad, Al-Adhkar, Yawm wa Laylah and Hisn, plus 44 imported Misc reports. The count includes repeated wording in notes and hadith text. Preserved the teaching examples in Al-Adhkar 535 and extended blessings mentioning the Prophet’s family. Compared saved text and source links with the planned changes, verified the reader snapshots and checked [Bulugh 1a](/bulugh:1a) and [Topical Musnad Ahmad 1](/ahmad-topical:1) live.

### Al-Adhkar source comparisons and pilgrimage prayers

- Linked 14 Al-Adhkar entries to source texts. Bilingual notes identify the shared wording and explain differences in attribution, occasion and conditions. The pilgrimage chapters now include the prayers formerly numbered 564, 566 and 572 with their three scholarly annotations. Verified all 17 changes in the live reader, three annotation pages, 24 search documents, all 1,240 remaining placements, five linked commentaries, translations, source grades and the shared references from Hisn and Mujtaba. Backed up and removed 17 orphaned Misc records and their empty grade rows. The other 250 Misc records were unchanged.

### Bulugh al-Maram

- Added [Bulugh al-Maram](/bulugh) to Compilations. Its 17 books contain 1,577 Arabic entries from the supplied edition. Related reports use lettered references such as 1a and 1b. Nine paired entries use the first printed number for navigation. Arabic notes now open directly with the text, without the repeated book name and number. The notes distinguish Ibn Hajar’s wording from the editor’s footnotes and explain collection abbreviations and exceptions in Arabic and English.

  Reviewed 68 entries previously in Misc and 267 with possible additional sources. Linked 59 of the former to source reports and expanded 107 of the latter. Added bilingual notes for the original 68, including differences in wording, grading and edition numbering. The 6,191 reader entries now include 6,185 links across 26 collections and six reports retained in Misc. Each of the last 32 had its own number. For 23 of these, the notes identify a source or parallel account and explain wording differences. Entry 51 also points to 49k. Additional mentions without a confirmed match remain in the notes.

  Moved Ibn Hajar’s comments and the accompanying editorial footnotes from 437 to 436, 1295 to 1294 and 1403 to 1402a–d. Entry 436 now includes the citation of Saʿid ibn al-Musayyib’s abridged mursal report. The notes retain the printed numbers and distinguish Ibn Hajar’s assessment of al-Uqayli’s chain from the editor’s judgment. Backed up and removed the three standalone Misc records. Verified all three corrections on the live pages, checked the affected counts for 436 and confirmed that 438, 1296a and 1404a still open. Compared all 6,191 reader references with the snapshot. Verified all reader URLs in search, the merged notes and removal of all three standalone search results.

  Verified all 115 headings, reader numbers, source assignments and chapter counts against the database and reader snapshot. Before merging 1403, compared all 6,194 notes with the backup after removing the headings and checked eight live pages, including 270 and its variants. Backed up and removed 59 unreferenced Misc records and their empty grade rows. Rechecked all 6,194 reader source IDs and references against the snapshot and verified the links and Arabic notes on all 23 newly matched live pages. Checked 52 changed pages on the live site, including the two routes for 79 and 125, the wording difference at 289 and the continuation in Ahmad 16095 at 1079. The original URLs for 79 and 125 still open their first variants. Confirmed the introduction and verified the original 6,194 search documents before merging 1403.

### Al-Adhkar parallel accounts and scholarly annotations

- Linked 19 entries to source reports and added bilingual notes distinguishing narrators and wording. Seven explanatory passages now appear in their chapters, five in introductions and two with the notes they continue. Eight scholarly annotations moved to chapter commentary with their original text and references. Verified all 26 changes on the live site, the eight public commentary pages, 44 search documents, all 1,243 remaining placements, ten other commentary links, translations and source grades. Backed up and removed 26 unused Misc records and their empty grade rows. The other 199 Misc records were unchanged.

### Al-Adhkar sources and commentary

- Linked 46 more Al-Adhkar entries to source reports. The notes preserve the imported Arabic and English and explain differences such as the age reported in 691. Three passages of commentary now appear in chapter introductions, including 661 on saying Bismillah before eating. Seven others follow the notes they continue in the same chapters. Verified all 56 changes on the live site, 81 search documents, 1,250 remaining placements, 25 commentary links, source grades and the bilingual narrator information for 310. Backed up and removed 56 orphaned Misc records and their empty grading rows. The remaining 225 Misc records retain their content.

### Retired action URLs

- The reader returns HTTP 410 Gone for `/do` and `/quran/do`, with or without a numeric item ID. Verified GET, HEAD and POST against the local reader and checked that unrelated paths bypass the rule.

### Short Quran links

- Valid short references such as `/6:125`, `/6%3A125` and `/quran/3:133-135` now return HTTP 301 directly to the translation-neutral Quran Study URL, such as `/quran:6:125`, with reader options preserved. Invalid ayahs and reversed ranges still fall through. Verified GET and HEAD redirects locally, including cross-domain routing from the Hadith host, with four routing and alias tests and a local replay of seven days of production 404 paths. All 3,382 matching requests resolved to 454 distinct passages whose endpoints were present in the Quran translation sitemap.

### Al-Adhkar narration variants

- Linked Al-Adhkar 225, 243, 286, 351, 359, 517, 590, 606 and 974 to eight source reports. Bilingual notes preserve the imported readings and explain differences in wording and narrator names. The Friday chapter introduction now includes al-Nawawi’s explanation formerly numbered 493. Verified all ten changes on the live site, 17 search documents, the 1,260 remaining placements, all seven affected commentary links, translations and source grades. Backed up and removed ten orphaned Misc records and their empty grade rows. The other 281 Misc records were unchanged.

### Al-Adhkar source links and chapter introductions

- Linked 64 Al-Adhkar entries to 61 source reports, including parallel narrations and repeated prayers. The notes retain al-Nawawi’s wording, translations, citations and grading remarks. Eight passages of author commentary now appear in six bilingual chapter introductions. The remaining entries keep their numbers and chapter positions. Corrected the English citations in 645 and 648. Verified the 64 live entries, six chapter introductions, all 1,261 placements, 38 commentary links, source texts, grades and 108 search documents. Backed up and removed 72 orphaned Misc records and their empty grade rows. The other 291 Misc records were unchanged.

### Virtual hadith notes

- Chapter and hadith detail pages now show **Note** or **ملاحظة** on the same line as the virtual collection note preview. Expanding or collapsing either language does the same for the other language within that hadith. Notes on neighboring hadiths stay unchanged. Regular footnotes are unchanged. Verified keyboard and click controls in Chrome on Riyad 273a and its chapter at 390 px and 1280 px. Client TypeScript checks passed.

### Hisn and Mujtaba sources

- Hisn 98, 204 and 225 now link to Suyuti 22120a, al-Nasai’s al-Sunan al-Kubra 10062 and Ibn Abi Shaybah 31080. Hisn 145 links to Al-Adhkar 853 and explains the different attributions. Mujtaba 365 shares the source of Al-Adhkar 281 and preserves the full report from Aisha. Verified all five live pages, the reader references, four commentaries, nine indexed documents and unchanged Al-Adhkar entries. Backed up and removed four unused Misc records and their empty grade rows.

### Mishkat and Al-Adhkar sources

- Mishkat 4176, 4295, 4297 and 4298 now link to Muslim or Bukhari. Al-Adhkar 634 and 894 link to parallel reports in al-Nasai’s al-Sunan al-Kubra. The notes retain the imported wording, translations and source citations. Mishkat 31, 264, 321, 458 and 2360 retain their page references after cleanup, including the restored Arabic for 31. Verified all 11 live pages, reader references, 10 commentary links, 21 indexed documents and unchanged source texts. Backed up and removed 11 unused Misc records and their empty grades. Confirmed that the other 367 Misc records were unchanged.

### Hadith contents

- Original and Canonical tables of contents now show a small, regular-weight entry count on a light grey background beside each heading, including expanded sections. Both views use the shared count pill’s soft style and existing outline data without extra requests or database queries. Verified on Ahmad Topical in Chrome at 390 px and 1280 px, including Arabic-only and English-only mobile views. Client TypeScript checks passed.

### Topical Musnad Ahmad

- Mapped all 2,735 headings in `ahmad-topical` to 286 canonical topics, adding 14 subjects including Witr, intercession and īlāʾ. The Hadith Index and its downloads now use each linked Musnad Ahmad original once, taking the first mapped topical occurrence when there is no native mapping. The topical book retains repeat references. Also mapped Abu Dawud’s introductory letter so the full mapping import can run. Checked source identities and digests across 25 collections. A read-only MySQL preview returned 10,437 distinct Ahmad originals from 11,514 links and excluded all 1,005 miscellaneous references. Tested filtered chapters, visibility and native mapping precedence.

- Added Arabic vowel marks and concise English titles to all 2,735 headings in `/ahmad-topical`. Preserved the source spelling and left four unclear expressions unvowelled, including a damaged quotation identified in English as Quran 7:172. Verified every saved title against the original Arabic after removing vowel marks, compared both languages across all 2,732 live outline entries and checked all three introduction pages.

### Midnight Markdown headings

- Markdown headings now use the Abu Dawud introduction’s Midnight color (#435876), weight 700 and no underline. Dark backgrounds use a lighter shade, and printed headings keep the dark ink. Inline bold stays at 700. Inspected the introduction in Chrome at 390px and 1280px, checked all six heading levels across shared screen and print styles, and passed seven tests covering Notes, print, Community, Easy Tajwid and the formatting guide.

### Book introduction headers

Book introductions now use the same bilingual breadcrumbs and heading styles as chapters. The book links open the contents, and Introduction and المقدمة link to the full introduction. Verified Sunan Abu Dawud at 390 and 1500 pixels and checked both language links in the Hisn and Sharh Hisn navigation tests.

### أحمد للساعاتي

Readers can browse al-Saati’s 24-volume topical arrangement of Musnad Ahmad in 88 main sections at `/ahmad-topical`. Of 12,504 entries, 12,462 link to Musnad Ahmad. The remaining 42 topical placements share 39 Arabic source records in `misc`. The notes preserve the original wording and label shared commentary. Five entries have no separate footnote in the EPUB. Entries 10 and 13 cite additional narrations in their notes.

Matching ignores honorifics and uses narrator chains, shared footnotes and excerpts within longer reports. The fifth pass added 919 links. For 340 entries with multiple qualifying versions from the same narrator, the reader links to the first in Musnad order. The sixth pass linked 403 more entries using Companion headings and earlier named narrators, excluding embedded metadata from comparisons. The seventh pass added 210 links, checking short variants against earlier reports and matching separate narrations within an entry. In that pass, notes for 35 entries gained links to an additional Musnad report. Entry 11233 preserves the edition’s wording and al-Saati’s note about the missing negation. The eighth pass linked 96 entries using chains continued from preceding reports, minor transcription variants, compound reports and distinctive excerpts. Entry 1726 links to Ahmad 24027 and cites 25972 in its note. Reports with conflicting transmission routes remain separate.

Verified the production catalog, the imported text and notes, and all 12,519 original reader references. Backed up and removed 5,802 unused placeholders and their empty default grade rows across the matching passes. Confirmed that each remaining placeholder is linked and matches the Arabic of its source entry. Checked fifth-pass links on live entries 250, 276, 301, 1242, 4993 and 6322. Confirmed all 919 fifth-pass search updates and 12,522 indexed documents including three articles. Verified all 403 sixth-pass links, Arabic texts, notes and chapter assignments after saving. Matched all 403 indexed URLs and notes against the database and checked live entries 16, 49, 4010, 5668, 6637, 9903 and 11233. Verified the seventh pass against all 210 saved entries and indexed notes, checked live entries 2989, 4652, 5542, 8537, 10394 and 10786, and confirmed the additional links on 2989 and 10786. Verified all 96 eighth-pass references, notes, source texts and chapter assignments after saving. Confirmed that 10594 remained among the 296 placeholders after that pass. Checked all 96 indexed URLs and notes against the database and confirmed the live links on 144, 1726, 3446, 4786, 10803 and 11460.

The ninth pass linked 20 more entries while preserving al-Saati’s Arabic and notes. Entries 2401 and 11651 cite Ahmad 2383 and 20499 respectively as additional reports. Entry 11203 links to Ahmad 7078, which includes أصدق لهجة من أبي ذر. Verified all 20 live pages, their indexed URLs and notes, both additional links, the full reader snapshot and the Arabic of all 276 remaining placeholders. That pass left 1757 and 10594 unlinked because the proposed transmission routes differed. The canonical heading import was pending at the time of that pass.

The tenth pass consolidated 13 split reports and removed the incomplete duplicate 10197, preserving its unique heading notes on 10198. Fourteen more entries now link to Musnad Ahmad, including 9674 from its footnote. Surviving numbers stay unchanged. Retired numbers have no redirects. Confirmed all 26 updated pages and search documents, removal of all 14 retired search documents and unchanged numbers and Arabic text for all 27,734 source records in the Ahmad comparison copy. Checked the 12,505 reader references, chapter boundaries and all 248 remaining Arabic placeholders. Entries 3158 and 4242 remain separate pending transmission evidence.

The eleventh pass restored headings from 337, 2569 and 3051 under water, rain and zakat recipients. Intermediate section numbers preserve existing chapter links. Removed the redundant heading entry 3834 and merged the commentary from 5366 into 5365. Entries 4122 and 6297 now link to Ahmad 7751 and 18610. Entry 9948 links to Ahmad 13987 and cites the other six reports in order in its notes. Entry 1702 still awaits confirmation of its transmission route. Verified the three new live sections, all 2,738 topical headings in the 25-collection canonical check, the full reader snapshot and all 240 remaining placeholders. Confirmed all 20 affected live pages and indexed notes, removal of five obsolete search documents and preservation of the Musnad source records.

The twelfth pass linked 24 more entries and joined fragments 2027, 2945 and 8270 to 2028, 2946 and 8271 respectively, retaining the original Arabic and notes. Entry 1757 now links to Ahmad 7201 and cites 7376 for its second chain. Cross-references in the edition helped identify 9165 and 10132. Verified all 12,497 reader references, the 213 remaining placeholders and the original Musnad numbers and texts. Verified all 27 live pages and indexed notes.

The thirteenth pass linked 28 more reports using the edition’s references to full narrations and its footnote chains. It moved the text of 2137 and 3899 into the notes for 2138 and 3900. Checked the EPUB section boundaries and canonical topics for water (338), rain (2570–2571), charity recipients (3052–3063), Safa and Marwah (3835–3836), prayer posture (2138–2141) and al-Mashar al-Haram (3900–3906). Verified the full snapshot, all 30 updated pages and indexed notes, and the 183 remaining placeholders.

The fourteenth pass linked 14 reports and restored 2888 and 2889 as footnotes to 2886 and 2887, including the missing end of 2887. Verified all 16 live pages and indexed notes.

Passes 15 and 17 restored 52 headings and placed 197 reports under them in EPUB order. These include the wording of the tashahhud, prostration, the Prophet’s scribes and biographies previously grouped under Umm Waraqa. Eight prayer headings no longer repeat part of the first report. Checked the assignments and unchanged Arabic, notes and references in the database. The canonical check passed for all 25 collections, including all 2,790 Ahmad Topical headings. Verified each of the 52 live section pages against the EPUB and checked all 197 indexed notes.

Pass 16 linked 18 reports and kept the three narrations in 9946 together with links to Musnad Ahmad 13208, 12976 and 12472. Verified the 18 live links and indexed notes, checked all 12,493 source references in the reader snapshot and checked that the 149 remaining placeholders match the imported Arabic.

Pass 18 restored 15 subsections for 53 reports, including the tashahhud reports of Ibn Abbas and Abu Musa and the exceptions to the prohibition of lying. Checked the boundaries against the EPUB and verified all 2,805 canonical assignments. Passes 19 and 20 linked 9214, 12000, 1624, 1959 and 2186 to Musnad Ahmad. The notes for 1624 and 2186 now include the portions that continued on the next page. Verified both continuations, all 12,493 reader references and the original Arabic for all 144 remaining placeholders. Checked all 15 live sections, the five new links and 57 indexed notes.

Pass 21 moved Abdullah ibn Ahmad’s comments at 7834 and 9884 into the notes for 7833 and 9883 and linked 4739 to Musnad Ahmad 14168. Pass 22 restored the two subsections on the Prophet’s household at 10613–10617 and 10618–10622. Pass 23 restored the continuation of each footnote across a page break and linked 1579, 1621 and 10617. Verified the six live report pages, both section pages, all 2,807 canonical assignments and all 138 remaining placeholders.

Pass 24 used the full reports at 2725, 9343 and 10208 to link the abbreviated reports at 7224, 8327 and 10511 to Musnad Ahmad 2219, 22075 and 7068. Verified the three live links, the reader snapshot and all 135 remaining Arabic placeholders. Checked all 18 updated search documents from passes 21–24 and confirmed both retired documents were removed.

Pass 25 linked ten excerpts to their longer reports and returned the commentary in 2988 to the notes for page 244. Pass 26 restored the poem in 9527 and recovered two reports from the same page. Readers can open 9527a and 9527b under the creation of Paradise and Hell without changes to later numbers. Verified the 13 live links, both reports in the new section, all 2,808 canonical assignments, the reader snapshot and all 124 remaining placeholders.

Passes 27–30 separated 12 reports previously folded into 10998, 8079, 10178 and 7958. Lettered references preserve the numbering of later entries. Six restored headings cover Zahir, al-Zubayr, Surat Fussilat, Hunayn, Awtas and the repentance of Kab ibn Malik. Verified the 22 affected entries in the reader snapshot and search index, the report order on all six live section pages, and all 2,814 canonical assignments.

Passes 31 and 32 linked 33 more reports, including 592 with a likely transcription error and 48, 4945 and 9201 with passages missing from the linked Musnad text. The notes preserve al-Saati’s wording, link 25 entries to related reports in the topical edition and reunite the split footnote for 6487. Verified all 33 live pages, indexed notes and chapter assignments, all 32 distinct Musnad texts and the full reader snapshot. The 91 remaining entries, including 1056 and 1414, retained their Arabic, notes and references.

Pass 33 linked entries 3725, 5223, 6374 and 6671 to Musnad Ahmad 1850, 937, 13575 and 16818 respectively. The note on 3725 records both readings, «ملبّيًا» and «ملبّدًا». Verified all four live links, indexed URLs and notes, chapter assignments and unchanged Musnad texts, the full reader snapshot and the unchanged Arabic, notes and references of the 87 remaining entries.

Pass 34 linked 35 reports to Musnad Ahmad, including alternate routes from the same Companion. Readers can compare the original wording in the notes. Entry 10336 links to the longer passage distinguishing the age of revelation from the age at death. Entries 8238 and 10594 now include their missing EPUB footnotes. Entries 6210 and 11802 remain unlinked because the similar Musnad reports name a different Companion. Verified all 35 live pages, indexed URLs and notes, chapter assignments, 32 distinct Musnad texts, the full reader snapshot and the 52 unchanged entries. Backed up and removed the 35 unused placeholders.

Pass 35 linked five more reports. The notes compare the readings of Amin in 1414, identify the explicit prophetic attribution in Ahmad 24120 for 1702, and distinguish the well dispute in 5769 from the shorter report in its footnote. Entries 5843 and 11374 preserve the differences in attribution between the two editions. Verified the five live pages, six cross-references, indexed URLs and notes, chapter assignments, unchanged Musnad texts, the full reader snapshot and all 47 unchanged entries. Backed up and removed five unused placeholders.

Pass 36 linked 4095, 8504 and 9971 to the surviving portions of longer reports. Their notes preserve the passages absent from the linked Musnad text. Entry 5498 links to Ibn Abbas’s report and cites Ali’s separate report in its notes. The pairs 5686 and 10241, 6210 and 11802, and 7847 and 10924 now share a source within each pair while keeping both chapter placements and their original wording. The explanation and footnotes from 1754 now appear under 1753. The separate 1754 entry was removed without renumbering later entries. Verified the 11 live pages, cross-references, indexed URLs and notes, removal of 1754 from the reader and search, updated chapter counts, unchanged Musnad texts and the full reader snapshot. Backed up and removed eight unused placeholders.

### Abū Dāwūd’s letter to the people of Makkah

Sunan Abu Dawud now opens with a bilingual introduction containing the letter, its chain of transmission and the source edition. Verified both saved texts against the import, checked all 23 section headings in both languages and confirmed the local contents link and article page.

### Book contents in edit mode

- Opening a book with edit mode enabled keeps its chapter links visible when the admin session finishes loading. Fixed a shared heading renderer that could trigger a browser `replaceChild` error.
- Reproduced the failure on Riyad’s first chapter in Chrome. Verified the chapter link stays visible and appears once with immediate and delayed admin sessions at 1280px and 900px.

### Book descriptions

- Readers can follow references to other books from Book details. Riyad al-Salihin now names and links al-Nawawi’s al-Adhkar and Sharh Sahih Muslim. Reviewed same-title works by author and left unavailable destinations unlinked.
- Added 241 links across 120 descriptions. Verified all 54 destinations, compared all 156 saved descriptions and 148 public catalog entries, and checked the rendered links on seven live book pages, including Riyad.

- Book descriptions use ordinary italics for titles and terms, simplified Arabic transliteration without diacritics, and Arabic terms followed by their English meanings in parentheses. Original Arabic script, honorifics and links are preserved.
- Backed up all 156 populated descriptions, updated 147 in the shared database, and verified every saved value. Checked 432 italic spans in the revised descriptions and confirmed that numbers, Arabic text and link destinations were unchanged. Compared all 148 public descriptions with the live catalogs and verified italics in Chrome on Bukhari, Shamail, Tafsir Ibn Kathir and Fath al-Bari.

### The Hadith Index follows original source headings

- The canonical contents, reader and downloads include al-Nasa’i’s al-Sunan al-Kubra and al-Matalib al-Aliyah. A new final chapter, **Merits of lands and cities** (فَضَائِلُ الْبُلْدَانِ), preserves existing chapter numbers. Only visible original hadith collections with their own mapped headings contribute entries. Future imports join as their mappings are applied.
- Book details now explain in English and Arabic how to compare narrations on one topic and link to all 18 source collections. Replaced the original placeholder in the shared database, refreshed the affected pages and verified the live Index and catalog responses. Confirmed all 36 links in Chrome at 390px and 1200px. The registration SQL preserves subsequent editorial changes.
- Apply the updated mappings with `npx tsx scripts/check-hadith-toc.ts --apply` during release. The shared canonical revision refreshes reader and download caches.
- Verified all 5,847 heading IDs and source digests. A read-only query with the proposed mappings returned 115,386 distinct original IDs from 18 books, including all 11,446 and 5,544 reports respectively. TypeScript and 16 index and download tests passed, including a simulated import and virtual-reference exclusion.

### Consistent Markdown typography

- Notes, print, Community, tafsir, hadith, commentary, introductions, history and formatting examples now share six heading sizes, even under a page title. Lists, paragraph spacing, quotes, callouts, highlights and tables follow the same styles. Captions use 80% and English footnotes use 84% of the local text size, respecting reader settings. Arabic paragraphs keep the same line spacing in tafsir and sharḥ pages and dialogs.
- EPUB passages use the same heading scale, table borders and proportional footnotes while keeping book layouts and dedicated Quran and Arabic fonts. Downloads refresh on demand.
- Compared Chrome rendering at 390px and 1280px, including Easy Tajwid, the live editors, saved Notes, print and EPUB. Added checks for all heading sizes, captions and footnotes and inspected the generated EPUB stylesheet. Stabilized the mobile quotation and footnote tests by setting the viewport before editing and waiting for the reader and fonts before tapping.

### Arabic in Markdown

- Plain Arabic and Arabic in backticks now use Kitab at 130% of the surrounding English text size, including headings, lists, tables and footnotes. The shared styles cover Notes editing, preview and print, tafsir, hadith and commentary, history, Community, excerpts and Markdown help. Standalone Arabic and Quran text keep their own scales. The formatting guide now uses the same heading and bold weights as the editor. The EPUB reader retains inline emphasis and downloads regenerate on demand with the new typography.
- Measured Easy Tajwid and Notes in Chrome at 390px and 1280px, including 19.5px Arabic in 15px paragraphs. Checked mixed-script samples across reader and article layouts, compared editing, preview and print, and tested Community publishing, formatting examples, bilingual commentary, EPUB layout and generated EPUB styles. Updated the signed-in blog test fixture and matched the EPUB layout test to the current passage.


### Note controls and metadata

- Header and footer action icons now use 20px sizing. The Links reference form uses compact 13px controls on one line, with the label above the field when space is tight. FM opens a resizable three-line editor with 12px monospace text. Checked both panels and toolbar sizing in Chrome at 320, 390, 768 and 1120px, submitted a reference with a simulated account and attachment response, and verified frontmatter preservation across editor mounts.

### Find and replace across all notes

- Check **All notes** on either search tab to search note bodies, including local drafts. The scrollable list shows counts and a highlighted excerpt. Find opens the selected match. Replace changes one occurrence, and Replace all asks for confirmation with match and note counts, including offscreen results. Titles and frontmatter stay intact. Signed-in searches require a complete online notebook listing. Changes save together on the device before individual notes sync.
- Verified in Chrome with 1,001 matching notes at 390px and 1280px, including wraparound navigation, cancellation and full replacement. Tested case sensitivity and repeat saves with a simulated account, and verified that a newer draft in another tab blocks the entire local batch. Rechecked single-note search and undo and ran the client type check.

### Markdown headings and bold text

- Markdown headings use Black (900) and bold text in paragraphs and lists uses Bold (700). Bold words inside headings keep the heading weight. Checked the live editor and preview in Chrome on phone and desktop layouts, tested nested emphasis, and verified computed weights in screen and print samples for notes, publishing, Community and reader content.

### Nested Markdown lists

- Nested numbers and bullets now align in the shared live editor. Wrapped lines stay indented under the item text. Checked the layout in Chrome at 390px and 940px and tested mixed lists, Tab indentation and copying the original Markdown.

### Adhkar book group

- The Adhkar search group brings together yawm-laylah, adhkar, mujtaba and hisn. Verified all four memberships in the database and with the catalog grouping service. Hisn moved from Spirituality to Personal Development. Verified that no books remain in Spirituality and that Hisn retains Beginner Books and Adhkar.

### Find text in a note

- Ctrl+F or ⌘F in the note editor now opens the Find tab. Choose Find to return to the selected match without editing the note. Switching to Replace keeps the search text and current match. Both tabs use the table of contents controls. Verified selection, keyboard navigation, replacement and undo in Chrome, inspected both tabs at 390px and 1280px, and passed the client type check and Easy Tajwid contents tests at 390px and 1440px.

### Notebook saves

- Saving, switching or closing a note now syncs that note independently. An untitled draft stays on the device without blocking another note or showing its title error there. Background retries continue past invalid or duplicate titles, and tag renames sync only affected notes. Late responses no longer mark newer edits as synced. A blank YAML title preserves the populated title field. Loading the editor keeps focus in the title if you started typing there. Server tests checked blank and explicit YAML titles. Reproduced the blocked save in Chrome with a simulated notebook account, then verified that item 96794 synced and the untitled draft remained editable. Also checked title focus during loading, overlapping saves, reconnecting with a duplicate title, and sampler saves at phone and desktop widths.

### Riyad al-Salihin chapter introductions

- Formatted 183 chapter and section openings in Arabic and English using chapter 0.01 as the model. Added 141 missing English translations, restored incomplete passages from the supplied edition and linked 427 Quran references in each language. Corrected ten verse references and four quotations after checking the Quran corpus and the supplied text. Compared all 390 heading records with the backup, verified both fields on every updated live page and inspected four chapters in Chrome at 390px and 1280px.

### Reference suggestions

- Type a book and number, a Quran reference by number or surah alias, or a juz, sipara, siparah, manzil or page number to jump directly from suggestions. A supplied surah name and number must agree. Updated the suggestion, Mushaf and result cache versions so older cached searches pick up the new lookup. Verified 89 local API queries covering all 12 stored Baqarah aliases and checked four Mushaf destinations. TypeScript and all 14 search and Meilisearch tests passed.

### Book and author search

- Suggestions and results now share a fast lookup for Arabic and English titles, short names, current and former book aliases, and full and short author names. Common spelling variants such as Bukhari and Bukhary match the same work. Exact matches appear ahead of partial book matches, and author searches can return more than three works. Verified with TypeScript and 13 search and Meilisearch tests, including filtered catalog fixtures across five collections.

### Arabic search

- Fixed missing matches in unquoted multiword Arabic searches and taught search to ignore three Quranic tanwin marks while preserving the original text in highlights. Checked the Quran text for all four occurrences of من بعد وصية and verified that suggestions and search rank 4:12 and 4:11 first against the existing index, including partial and vocalized input. Quran indexing now normalizes body_ar_alt for search, falling back to body when blank and preserving the reader script for snippets. Verified all 6,237 projected Quran records, including the four phrase occurrences, and passed all 12 search and Meilisearch tests. Refresh existing documents with `npm run reindex:search -- --book quran --source record` after deployment.

### Virtual hadith notes

- All 512 Arabic notes in Riyad al-Salihin now have English translations. Added 420 translations and reviewed the previous 92 against their Arabic notes and linked hadiths. Standardized punctuation and paragraph breaks while preserving Arabic wording and vowel marks. Compared all 2,940 records with the backup, verified both note fields on all 512 live reader records, and checked mobile and desktop layouts in Chrome at 390px and 1280px.

- Added 62 Arabic notes from Imam al-Nawawi’s Riyad al-Salihin, including 56 from chapter 0.33 onward. Checked all 2,940 collection records against the pre-import snapshot and confirmed the new notes on all 62 live detail pages. Chrome showed the navy styling in live chapter 0.33 and on local detail pages 267, 1511a and 1882b. Those live detail pages still use dark text.

- Removed printed page and report numbers from 1,268 Al-Adhkar notes and 1,148 Yawm al-Laylah notes. Preserved commentary, repeated-number labels and parallel narration notes. Verified all 2,418 records against the expected notes, unchanged English notes, Arabic report text and linked hadith IDs after saving.

- Hadith detail pages now show Arabic and English virtual collection notes in the same navy as chapter and section pages, at the standard hadith footnote size with a 12px margin above the whole note. Paragraphs inside the note keep the standard hadith spacing (0.25rem). English notes use the standard 14px size. Nested citations stay grey. Verified on Riyad al-Salihin 77, Riyad al-Salihin 273a and Hisn 190 in local Chrome at 1280px and 390px by inspecting the rendered notes and comparing computed margins, sizes and colors.

### Arabic honorifics

- Shortened 1,611 honorifics in 58 Arabic articles, 199 book notes and 384 commentary passages across seven recent imports. Preserved examples that teach the wording of a blessing. Compared all 641 records with the planned replacements, checked hadith links and reader snapshots, and confirmed ﷺ and ؓ on the live Sharḥ Ḥiṣn page for Abu Dawud 30.

### Book introductions

- The Introduction chapter now expands, filters and highlights like the other chapters in Book contents. Back restores the filter and expanded rows. A genuine chapter zero stays separate. Checked Arabic, English and article number searches, title language controls and Back in Chrome across hadith, Sharḥ, Quran translations and tafsir, including al-Luʾluʾ wa-l-Marjān's chapter zero.

- Full introductions and individual articles now use the chapter Headings menu and the sticky rail from 992 pixels up. Numbered headings, the selected article, address, keyboard arrows and reading dock follow each other. Scrolling adds no browser history entries. Returning to the top restores the chapter address and reloading a numbered link opens just that article. Footnotes keep the full chapter open, and Back restores the reading position. Checked all 11 Sharh Hisn articles on phone and desktop, landscape arrow navigation in both Hisn books and menu clearance below the Quran header.

- Introductions share chapter language preferences and passage sizing. Titles, text and notes resize together without moving the current article. An article with only one language remains readable. Checked both languages at 100% and 125% at 390 and 1366 pixels, and verified Easy Tajwid stays visible with Arabic selected.

- The first reading links back to Introduction in hadith and Sharḥ books. Cached articles, redirects and adjacent links refresh when article membership changes. Sitemaps and search indexing now include numbered links, including introductions in the separate Sharḥ catalog. Checked all 28 article links and IDs across 17 works against the reader, first and last article edit scopes, cached first passages and the four sitemap families. Refresh the affected introduction search documents on release to update existing results.

- JSON, downloaded EPUBs and the EPUB reader now follow each virtual collection's chapter and section order while preserving the original reports and linking to the corresponding commentary. Downloads refresh when either source changes. Compared 20,528 placements across 10 works, checked Sharh Hisn's 11 introductory articles, 22 chapters, 132 sections and 267 commentaries, and verified that the first commentary starts on printed page 56. EPUBCheck and the browser reading tests passed.

- Added English translations of both Hisn al-Muslim introductory articles and their 14 notes. Verified the Arabic was unchanged, checked both languages on the local chapter and individual article pages in Chrome, and compared the JSON and EPUB downloads with the saved texts and references.

- Books with authored introductions now group them under one expandable Introduction chapter. Articles start at 1, even when the original chapter-zero sections start elsewhere. Each article has a separate numbered URL, previous and next navigation, and its own bookmark. Older article anchors and numeric source links still work. JSON downloads include the chapter, ordered article IDs, texts and links. Downloaded EPUBs and the EPUB reader use the same chapter and numbered sections. Updated cache versions so old outlines and downloads refresh. Checked all 28 article links and the outlines of all 17 books with introductions, compared JSON and EPUB with reader content for Hisn, its Sharh, Easy Tajwid and al-Luʾluʾ wa-l-Marjān, and tested mobile and desktop navigation in Chrome.

- Arabic article titles now stand out above the body text. Bilingual titles have more breathing room, and Markdown subheadings use a muted color without underlines. Body text and footnotes retain their existing sizes. Verified by applying the local styles in Chrome at 390 and 1366 pixels on Sharh Hisn, Riyad al-Salihin and Al-Adab al-Mufrad, including sample Markdown headings. Checked Bukhari 1/1 for unintended changes.

### Book switchers

- Standalone Sharḥ pages and hadith explanation menus now show the same short author names. Titles distinguish different works by one author and serve as a fallback when no short author name is available. Search still finds book titles. Sharḥ page responses use a new cache version. Verified Majdi al-Ahmad on Abu Dawud 30 in Chrome at 390 and 1440 pixels, including title search. All 22 switcher and Shurūḥ tests passed.

- The shared book menu no longer shows language codes beside names. Shurūḥ also omits numbered suffixes from repeated entries while keeping each passage selectable. Verified in Chrome at 390 and 1440 pixels by inspecting the menu, filtering authors, switching entries and checking language controls.

### Hisn al-Muslim

- Sharḥ books with introductions now show an expandable Introduction row above Chapter 1 and a link in Book contents. Readers can filter article titles in Arabic or English, link directly to an article and continue to the first commentary. Verified all 11 Hisn texts and IDs against the import and outline at `/sharh/sharh-hisn/introduction`. Chrome tests at 390 and 1440 px covered expansion, collapse, Arabic filtering, article links, reload and the next commentary link. All 12 Sharḥ browsing tests passed, including the corrected check for stacked mobile book controls.
- Sharh Hisn al-Muslim now appears under Hisn al-Muslim in the Sharḥ catalog. Added its collection membership and refreshed the running catalog and cached page. Verified the public catalog API and opened the book from `/books?sharh` in Chrome.
- Removed the opening Hisn number and page line from all 267 blue notes. Compared every remaining note, Arabic passage and hadith link with the saved originals. Verified entries 1, 133 and 267 through the local reader API after refreshing the cache.
- Added Majdi ibn Abd al-Wahhab Ahmad’s Arabic Sharh Hisn al-Muslim under `/sharh/sharh-hisn`. Verified all 267 numbered passages, printed starting pages and Hisn links after import from `96495.epub`. The reader service returned all 22 topic groups and the first commentary from printed page 56. The Sharh’s introduction includes 11 Arabic articles with footnotes and English headings. Verified all 11 article texts and their order through the reader service, including the end of “The Virtue of Remembering Allah” on page 56, and rechecked all 267 commentary links.

### Sharh alignment

- Across three passes, moved 286 commentary passages to the hadiths they explain and removed 354 misplaced copies. Kept shared commentary and distinct transmission routes, corrected the Riyad 712b link to Muslim 674a, transferred three English translations and archived an alternate translation for Bukhari 6540. Compared passages without changing stored honorifics or spacing. Verified all 640 corrections against saved text and source identifiers before and after each transaction. Rechecked Bukhari 3 and 4 and confirmed each now has one passage apiece from Ibn Hajar and al-Ayni.

### Staged reader readiness

About, terms and privacy pages render without waiting for a book redirect lookup. Staged API and reader checks use a temporary cache so they test a cold render without competing with the live cache. Readiness failures now report the last HTTP status, unexpected content or request error. The deployment test checks for an unexpected catalog lookup.

Reproduced the failure on be0e176 with a delayed catalog response. The rebuilt candidate passed all three readiness checks under the same delay and with an unresponsive database. Verified the public documents, trailing slash and book alias redirects, and confirmed an API initialization failure still blocks release.

### Page-scoped cache flush

An admin `?flush` refreshes the page, its book metadata and shared source rows without clearing unrelated books, introductions or searches. Browser refreshes with only cache keys delete the requested paths directly. Saving content still refreshes the broader dependencies of the edit.

Verified the local Hisn flush manifest against an isolated cache of 2,060 sample entries. Only the entry sharing its introduction was removed. All 22 focused cache and navigation tests and six Chrome flush tests passed.

### Book description editor

The description pencil and other book actions now open on Hadith and Sirah contents pages without a “Service unavailable” error. The same MySQL column fix lets the search worker check for virtual books after edits.

Verified the editor response and stale-save protection for Hisn and Bukhari, and checked the virtual-book lookup for both. In Chrome, opened the Hisn description using the corrected response, simulated a save and confirmed the updated text appeared in place.

### Editing book details

Admins in edit mode can use the small pencils beside each English and Arabic contents heading. Expand **Book details** to edit the short names, full titles, authors, short author names, author’s death, publication year, publisher, aqidah, book size and description, even when a field is empty. Sharḥ pages use short names for their headings, so the longer names appear in the details editor. Tafsir pages now supply short author names and the canonical index supplies publication and author details. Entry totals remain calculated.

Inspected the editor in Chrome on phone and desktop layouts and checked Hadith, Sharḥ, translation and Tafsir contents. A Playwright test simulates saving each heading and short name independently and checks that the full title stays intact.

### Hisn al-Muslim names

The [/hisn](https://hadithunlocked.com/hisn) contents page now reads **Hisn al-Muslim** and **حِصْنُ الْمُسْلِمِ**. The short names are **Hisn** and **حِصْن**. Both full titles remain in **Book details**.

Verified the heading and expanded details in Chrome, all four names in the public API and the updated names on all 267 entries in the reader snapshot. Checked the JSON and EPUB titles and confirmed all 267 numbered search results use the new short name.

### Zero-count icons

Hadiths and headings with no Shurūḥ now show a muted book icon and 0. An empty count cannot open a dialog. Reader likes and reflections, discussion votes, Community reactions and the search filter icon use the same muted style at zero and regain normal contrast when the count increases. These actions remain available at zero.

Verified in Chrome at phone and desktop widths using Muslim 110d and Bukhari 1, including empty and populated Shurūḥ, a Community like changing from zero to one, and applying a search filter.

### Shurūḥ in the hadith reader

Open a commentary without leaving a book, heading, introduction article or hadith. In a hadith’s action bar, the book icon and count follow comments and precede the details icon, with the same styling as likes and comments. Closing the dialog keeps the original button in place even if content above it finished loading. The book menu lists works with coverage in that book, identifies the sample passage and links to the work’s contents for that book.

Hadith detail pages show one explanation at a time. The inline explanation, Sharḥ and Tafsir readers and both dialogs share English and Arabic typography, including heading sizes, line height, paragraph spacing and footnotes. Long explanations on hadith detail pages start collapsed. Read more and Show less beneath either language expand and collapse both columns together. On both the hadith detail page and the Shurūḥ dialog, desktop visibility controls sit above their respective columns without extra divider lines. The switcher row lets the page background show through while the picker and menu keep their white backgrounds. Dialogs still show the full explanation. The inline reader and dialogs share a searchable author switcher with language labels and links to the full work. Bilingual passages open side by side on desktop. Phones offer English, Arabic or both. Single-language passages use one column. Direct links to individual explanations select the relevant entry.

Chapter pages, including canonical views, fetch the available choices together and load hadith commentary text on demand using the source reference. Older cached reader data is revalidated when it lacks the new fields.

Verified with client and server type checks, five cache tests and Chrome checks at 390px and 1440px covering the action bar, modal dismissal and focus, languages, author filtering, computed typography across all five views using Bukhari 1 and Quran 2:255, switcher backgrounds, column control placement, synchronized expansion and collapse, detail links, heading and introduction sources, book coverage and the shared Tafsir and Sharḥ switchers.

### Continuous reading from hadith introductions

Readers can keep scrolling from a hadith book’s introduction into its first readable chapter or section, including books that begin at 0 or 0.01. The address, title and navigation follow the visible passage as readers scroll forward and back. Direct introduction links and bookmarks remain available.

Verified with the client type check and four Chrome tests covering article links in Mishkat, Riyad, al-Lulu wa-al-Marjan and Shuab, chapter zero, backward reading and a Quran translation introduction. Inspected the transition at 390px and 1320px.

### Book downloads after title edits

A title or author edit now changes the download cache key even when the numbered entries stay the same. This prevents the JSON download from serving an older title after an edit.

Reproduced the stale title by adding tashkīl to a test book. All 12 download tests passed after the fix, including reuse of the updated file on the next request.

### Hisn al-Muslim

Find **Hisn al-Muslim** at `/hisn` in **Beginner Books** and **Spirituality**. The full and short Arabic titles, both introduction headings and all topic and chapter headings now include tashkīl. The two-level contents group 132 chapters under 22 topics. Each topic and chapter has a short English heading alongside the Arabic. Chapter addresses now use the topic and section numbers, while all 267 numbered entry links stay the same. The author's introduction and the section on the virtue of remembrance are available at `/hisn/introduction`. Arabic notes preserve the edition's citations and wording. When several cited reports match, the book with the earliest catalog ordinal takes precedence. Entries 98, 204 and 225 retain the Arabic text without a separate matching hadith. The 264 bilingual entries join the daily rotation and random selection for Sunnah of the Day.

Refreshed the stale production listings and verified the homepage and catalog in Chrome. Confirmed all 156 Arabic headings through the public API and the full title in both downloads. Checked every entry and chapter against the extracted EPUB, both introduction articles, the refreshed virtual snapshot and the 267-entry JSON download. Verified both catalog groups and a random bilingual Hisn reminder through the local API. Checked all 154 headings in the reader API and EPUB navigation, inspected the bilingual headings in Chrome and verified that search links the morning and evening introduction to `/hisn/5/1`.

### Arabic headings in the EPUB reader

Arabic-only headings now read right to left across joining marks such as ⁀, even in English commentary. Easy Tajwid keeps these headings centered. Mixed English and Arabic headings retain their original direction.

Checked all 19 affected Easy Tajwid headings at desktop and phone widths. A browser regression test verifies the word order and centering in al-Masad 111:1 and the direction of the English heading below it.

### Full-screen EPUB reading

Choose the expand icon beside **Bookmarks** to fill the screen with the book. **Contents**, **Bookmarks**, the page arrows and **Aa** share one top row. Use **×** or Escape to return to the regular reader. The book follows the text as the pages resize. On browsers that decline full screen, the book fills the available tab.

The EPUB reader and Mushaf now share the browser’s full-screen controls. Following a link out of the reader restores the site navigation. A missing chapter also exits full screen so **Retry** stays accessible.

Checked native and fallback views in Chrome and WebKit, including phone and desktop layouts, a long translation, a linked Quran subpassage at 150%, page turns and the size slider. Verified bookmark and contents navigation, exit from the browser, recovery from an incomplete EPUB and the Mushaf’s return to the selected page.

### Opening an EPUB from a book page

**Read as EPUB** now has a full-size button beside **Start reading** on hadith, sharh, Quran translation, tafsir and history pages. On smaller screens, the reading buttons appear above **Book details** and the compact JSON and EPUB downloads. Long commentary labels can take their own row.

Checked the five book types in Chrome and WebKit at phone and desktop widths with book details open and closed. Verified that returning from the reader and choosing **Read as EPUB** opens the correct edition, including a tafsir whose reader and book page use different names.

### Page turns in the full-screen Mushaf and EPUB reader

The outgoing page lifts toward the spine and the incoming page settles into place. Both readers use the same 420 ms turn, mirrored for right-to-left reading. The EPUB reader also accepts horizontal swipes and trackpad gestures. The existing dock and arrow keys still work, and reduced motion skips the animation. Selecting text, scrolling vertically or zooming leaves the page in place.

Checked forward and backward turns in Chrome and WebKit with the full-screen Mushaf, Riyad al-Salihin, Arabic Tafsir al-Iji and a phone-sized Bukhari page. Inspected both stages and tested reduced motion, touch swipes, trackpad momentum, bookmarks and ayah selection.

### EPUB contents and footnotes

**Contents** opens at the current heading. Expand chapters and sections with the chevrons, or choose a title to jump to it. Hadith, sharh and history books use the headings available in each work. Quran translations link to surahs, passages and titled subpassages. Tafsir links open the commentary covering the selected range. The downloaded EPUBs include the same outline, with one chapter listing even when a chapter spans multiple files. Heading edits refresh the affected EPUBs. The canonical hadith index now uses source entry IDs for its links.

Footnotes and their hover previews use 80% of the reading text size, including at the smallest **Aa** setting. Arabic and Quranic quotations keep their respective typefaces. Downloaded EPUBs also use smaller notes. Page ornaments stay together at column breaks.

Verified five book types with EPUBCheck and followed the sidebar links in the browser. Compared 21,109 existing entry IDs and their order with the previous editions and checked all 7,952 section and subsection links. Measured notes and previews at 70%, 100% and 150% and checked the downloaded Bukhari typography in WebKit. Both TypeScript checks, 11 book download tests and 41 focused reader tests passed.

### Reading size, EPUB navigation and Quran translation subpassages

The reading dock now has one **Aa** slider in place of the three text-size buttons. It adjusts the site while browsing, the passage on reading pages and the book in the EPUB reader. Each setting is remembered separately on the device. Reset restores the current view to 100%, including the smaller default on phones. The percentage appears in smaller type in both the dock and the open slider.

**Book details** takes readers straight to the current book’s overview, even after several page turns or when opening a shared EPUB link. It stays on the same line as **Contents**, with the book title centered. On narrow screens, the same button appears as a back arrow.

EPUB text can be set from 70% to 150%. Headings, Arabic, translations and notes resize together while the page frame and controls stay in place. A smaller size fits more text on each page. Resizing a long passage follows the text being read, and arrow keys adjust the open slider without turning pages.

Quran translation EPUBs now include the website’s titled subpassages within each passage. Each has a linked ayah range, continuous Arabic and translation, and its own notes. Note numbering continues through the parent passage. Passages without a complete set of subheadings stay together. Translation EPUBs refresh on the next request and after changes to subpassage headings or boundaries. JSON downloads are unchanged.

Checked all 21 translations against the 621 passages in Quran Study. Compared all 869 subheadings and links, Arabic, translation text, ayah IDs and footnotes in The Clear Quran and Saheeh International. Both books passed EPUBCheck without warnings. Checked the shared slider in Chrome and WebKit at 320, 390 and 1240 px, and tested all five EPUB layouts at four text sizes in Chrome. Verified the toolbar and percentages in Chrome and WebKit from 320 to 1100 px at default and enlarged site sizes. Reproduced a 33 px offset with an older book stylesheet in Chrome and confirmed the controls now align on Riyad al-Salihin page 7 at 70% on desktop and phone. Followed Book details after a page turn in six books across all five book types on desktop and phone, including Easy Tajwid’s shortened tafsir URL. Both TypeScript checks, 16 server and shared tests and 13 focused browser tests passed, including view changes, saved sizes, reset, keyboard navigation and resizing mid-passage.

### Switching tafsirs on iPhone

In the Mushaf, tapping a language or a book now works on the first tap in the Tafsir dialog. On iOS, the picker could close when focus moved to the dialog before the tap reached the button or book. Changing books keeps the same ayah open.

The dialog and full Tafsir page now show **English** and **Arabic** above search, with larger tap targets for both languages and books. English includes bilingual works. Search still covers both groups. The list fits short dialogs and landscape screens, and Escape in the search field closes the list without closing the dialog.

Verified in Safari and an embedded WKWebView on an iPhone 17 simulator running iOS 26.5. In portrait and landscape, switched from Mokhtasar to Abu Hayyan and back on Quran 2:2. The reader TypeScript check and 23 browser tests passed across desktop Chrome and Playwright WebKit. These covered direct book taps, search across languages, the last book in a short dialog, keyboard navigation and dismissal. Also checked switching translations and Sharḥ on a phone-sized screen. Testing in the Chrome app on a physical iPhone remains open.

### Book introductions and Next links

Easy Tajwid’s introduction now appears before al-Nās as a separate article. It retains the original heading, text and signature. Next opens 114:1, and Previous from 114:1 returns to the article. The lesson keeps its original link, video and six footnotes. The EPUB lists Introduction before the surahs. The JSON download stores the article in `introductions` and keeps all 32 lessons in `entries`.

Mokhtasar, Ünal, Dawat, Ishraq and Yusuf Ali now use the same book introduction layout. The headings list, Next link and reading dock lead to each tafsir’s opening invocation at 1:0. The separate Yusuf Ali translation still opens its first Study section. Older numeric links to hadith introductions now open the article, including Mishkat’s introduction, which could crash the reader. Numbered sections in chapter zero remain readable.

Checked all 16 introduction routes and followed Next in Chrome at 390 and 1440 px. Tested direct links in a fresh reader process, verified that the browser refreshes an older cached introduction missing its Next link and followed numeric links to four hadith introductions. Rejoining the Easy Tajwid article and lesson from the shared API with the original divider reproduced the original SHA-256 checksum. Verified separate search results, compared the JSON with the saved text and checked the EPUB contents and reading order. EPUBCheck reported no errors or warnings.

### Easy Tajwid reading order

Easy Tajwid opens on the Surahs tab. Start reading takes you to 114:1. Scrolling, headings, the reading dock and arrow keys follow descending surah numbers and ascending ayahs, skipping gaps and stopping at the book’s boundaries.

The tafsir reader keeps the current ayah, URL and dock in place when an earlier passage loads. Start reading now shows the same basmalah translation as a direct link. Crossing into another surah keeps the text on screen while that translation loads. Jumping to a surah positions its heading below the book picker.

The contents, Quran navigation drawer and print chapter list use published commentary coverage and update when commentary changes. Juz and Manzil links open the first covered passage in book order. JSON and EPUB downloads follow the same order.

Checked all 32 current passages from 114:1 through 108:3 against MySQL and scrolled through them in both directions in Chrome at 390 and 1440 px. Verified mouse and emulated touch gestures, a delayed basmalah translation, the seven surah openings, Juz 30 and Manzil 7. Matched the JSON entry IDs to the EPUB contents. Across the reading order and introduction changes, both TypeScript checks, 45 browser tests and 34 server and shared tests passed.

### EPUB reader and downloads

The reader now lays out the book on two facing pages on desktop and one page on phones, with a title page, running headings, references and numbered notes. The reading dock and arrow keys turn through long passages. Bookmarks can return to a continuation, Tab stays on visible links, and notes and return links turn pages without scrolling past the book.

Hadith separates the chain from the report and grade. Sharh quotes the linked report before the explanation. History uses chapter openings and narrative paragraphs. Bilingual Sharh and History place English and Arabic on facing pages where space permits. Tafsir prints the Quran passage before the commentary. Quran translations follow the website’s passage and subpassage headings, with continuous Arabic and translated text, individual ayah links and notes after each group. Surah openings include the basmalah except in surahs 1 and 9, with the selected translation where available.

Downloaded EPUBs include the same source texts, headings, Arabic typography and notes. Existing EPUBs regenerate on the next request. Changes to quoted reports, Quran text and Quran passage boundaries refresh the affected books. The JSON format and its cache version are unchanged for books in standard reading order.

Verified all 21 translations against the 621 website passages. EPUBCheck reported no errors or warnings in Bukhari, Ibn Daqiq, The Clear Quran, Tafsir al-Iji and Islamic History. Matched all 21,104 entry IDs to the JSON exports and checked note links, repeated downloads and HTTP 304 responses. Both TypeScript checks, 13 server tests and seven Chrome tests passed, including desktop and phone page turns, font resizing, bookmarks, cross-page footnotes and recovery from an incomplete download.

### Structured data for Google Search

- Restored breadcrumb JSON-LD for book and reading pages on both domains. Each trail uses absolute URLs from the library through the book to the canonical page, skipping intermediate chapter redirects. Verified all 11 breadcrumb examples sampled from Search Console, plus Quran 15:43 and Iji 73:1–19, on a local production build. Google’s Rich Results Test accepted the Bukhari and Iji breadcrumb samples in code mode.
- Community articles and blog posts now include the published cover and permalink in their own JSON-LD. Untitled notes no longer repeat the post text as a headline. Checked all 137 article and blog pages in the local sitemap, all six forum examples from Search Console and five untitled notes. Google’s Rich Results Test accepted the blog sample in code mode. TypeScript, the production build and 22 metadata, domain and sitemap tests passed.

### README and reader caching

The [README](README.md) now combines repeated feature descriptions, clarifies when sign-in is required, and corrects the setup and search indexing instructions. The [caching guide](README.md#how-caching-works) follows a request through the reader and API, explains browser reuse, and pairs December 8 production timings with local checks. Verified the links and checked the commands against the project scripts. The local HTML example returned a miss followed by two hits, and the conditional API request returned HTTP 304 with `reader-validated`. All 27 focused server tests and 11 Chrome cache tests passed.

### Reader URLs and navigation

- Public HTML now uses complete API addresses for canonical Hadith outlines, Community and blog images, and profile photos. Search pages keep the query in their page data without exposing the internal search route. Checked the rendered HTML, image previews, outline loading and cache keys. Replayed successful public search responses locally for both sites because local Meilisearch was offline. Browser tests covered failed searches and retries.
- Quran links now lead directly to the appropriate tafsir and translation catalogs, EPUB readers, memorization help and Quran settings. Older catalog and Mudhakkir addresses resolve to their destination before switching domains. Cross-domain page redirects remain HTTP 302. Verified HTML, GET and HEAD responses on both production hostnames using the local build, plus single-domain redirects.
- Quran references in translation and tafsir EPUBs now link directly to quran.islamunlocked.com in downloaded books and the web reader. Checked all 7,413 passage and ayah links in the Khattab and Iji exports, including 15:43 and 73:1–19. Verified cached downloads and opened both books in Chrome using the production hostnames locally and a single local origin.
- Previous and next links in virtual Hadith collections skip empty and repeated report numbers. The sitemap uses the same selection rule and excludes chapters that redirect to a section or decimal chapter. Compared the local sitemaps with production and verified the removal of 1,353 redirecting chapter entries, seven missing reports, five alternate forms and seven repeated entries. Tested navigation in both directions in Riyad and Ibn Rajab.
- History and Sirah passage links still open at the selected passage. Their canonical and preview URLs now identify the containing section or chapter page. The Hadith site lists these pages in `/sitemap-history.txt` and uses the same destinations for recent updates. Checked all 9,692 passages in History, Ibn Hisham and YQ Sirah against the reader’s order. They map to 2,076 distinct pages, including chapter openings, passages between sections and later pages. Verified all 25 destinations with a page offset or passage parameter and tested passage focus, navigation and sharing in the browser.

## 2027-01-02 · Mixed collection compatibility (`4d95119`)

- Old Misc report and commentary links now use each collection’s registered prefixes in `books.properties.legacyMiscPrefixes`. A collection can continue to supply topics for a linked source through `canonicalIndexSourceId` after it gains physical reports. Verified physical and linked redirects, missing and ambiguous prefixes, and mixed collection indexing with regression tests and rolled-back database checks.
- Converted Mishkat, al-Adhkar, Ahmad Topical and Bulugh to mixed collections. They now own 185 former Misc reports and retain 26,439 linked entries. Verified all 26,624 placements against the export and search index, all 185 legacy destinations, 292 commentary URLs and 11,072 Ahmad topical assignments. No virtual entry references Misc.

## 2027-01-02 · Mixed physical books and Al-Mukhtarah (`9bc20bf`)

### Physical hadith collections

- Physical books now offer **Insert original hadith** and **Link existing hadith** after either kind of entry. Cancelling a draft leaves no placeholder. Original and linked entries share the book’s ordering and numbering. Notes in Arabic and English start collapsed, separate from source footnotes. Linked entries have their own collection controls, and removing a link keeps the source. Updated chapter and canonical navigation, catalog counts, reminders, search, MCP lookups and exports. Verified both admin actions and note behavior in Chrome, exercised bilingual saves, numbering conflicts, reordering, replacement and removal in isolated MySQL fixtures, and ran search and download regression tests.

### Al-Mukhtarah

- Converted Al-Maqdisi’s collection in Masanid and Compilations to a physical book with 1,659 originals, 3,575 links to other collections and 160 transmission continuations linked inside the book. All 5,394 numbers and 734 contents records retain their order and references. There are no remaining Misc links. Entry 2519 preserves the chain and editorial explanation where the edition lacks a connected matn. Compared the EPUB and corpus, checked the migration against the original placement and source records, verified all 5,394 export and search entries, refreshed reader caches and tested collapsed notes and separate footnotes in Chrome. The migration audit flags uncertain matches and source boundaries for editorial review.

## 2027-01-01 · Four levels in original book contents (`ebb28ce`)

- Original hadith and history contents support numbered fourth-level topics in physical and virtual books. Editors can add topics under subsections. Reader links, breadcrumbs, search and EPUB navigation preserve the hierarchy. Existing four-number canonical links keep their meaning.
- In Suyuti’s Actions chapter, expand Rightly Guided Caliphs to see Abu Bakr, Umar, Uthman and Ali. Abu Bakr retains both child headings. Applied the production view and hierarchy migrations, verified all 7,780 report references and assignments, refreshed the reader cache and confirmed both levels in live Chrome. Checked the fourth-level page destination and all four indexed introduction links. Local checks covered virtual books, desktop and mobile layouts, both TypeScript checks and 319 passing tests with seven skipped.

## 2026-12-30 · Ayah Study improvements (`e9bd3686f247`)

### Check Ayah Study before release

- Production staging now stops if either read-only audit fails. Checks cover references, duplicate explanations, footnotes, dictionary links, combined syntax coverage and generated search documents.
- Verified against 35,265 active notes and 18,153 Daas and Safi sections. An unreachable test database blocked staging with audits enabled. The database-free startup check still passed.
- Checked all 234 gaps in Al-Kharrat against the scanned edition. None has a separate numbered entry. The [editorial review](docs/AYAH_STUDY_NOTES.md#ayat-without-a-concise-entry) lists the printed pages.

### Edit Gloss, Rhetoric, concise Grammar and Abrogation inline

- Admins can correct individual explanations without changing their links. Rhetoric shows how many ayat share an edit. Saves refresh affected reader and dictionary caches and queue individual search updates.
- The production migration preserved the imports and verified 35,251 editable records across 37,156 ayah placements. Concise Grammar cites the source ayah for 25 shared excerpts. Rhetoric links the comparison at 2:33 and 24:29. Gloss omits a punctuation-only definition at 86:15. All 182 Abrogation entries retain their formatting without HTML in the editor.
- A second review added 82 cited Grammar placements and consolidated six more Rhetoric pairs while preserving their source credits. Shared Grammar notes now show the affected ayah count when editing. All 6,236 ayat have syntax from at least one author. The audit verified 35,265 active notes, 37,238 placements and 10,364 Gloss lemma links.
- Rebuild the index at release. All 34 server tests and 16 browser tests passed. Verified the search projection and individual reindex samples, inspected the four inline editors, and tested simulated saves, stale edits and cache tags. See the [editorial review](docs/AYAH_STUDY_NOTES.md).

### Cite Safi on the opening letters of eight surahs

Grammar now quotes Safi’s explanation and footnote from 2:1 at the start of surahs 28, 30, 31, 32, 40, 41, 45 and 46. Each entry names the source. The reader cache revision changed so previously cached responses refresh on release. Verified all eight production entries and their generated search links, confirmed six unsourced entries remain empty, and audited 18,153 sections with no errors. All eight study search tests passed. Verified the attribution and footnote at all eight live Grammar endpoints and in Chrome at 28:1. Production search still used the previous document IDs during verification and lacked all eight entries.

### Correct three words in the Digital Khatt Indo-Pak Quran

The full ayahs and word-by-word text now agree with QUL’s December 29 update at 4:15 (word 16), 30:45 (word 5), and 39:56 (word 7). Verified all three ayahs, 47 words, and three verse markers against both source files in production and through the live surah and edition endpoints after refreshing the reader cache.

### Read Daas and Safi by ayah in Ayah Study

- In Quran Study and Mushaf Study, Grammar shows Ahmad Ubayd al-Daas and colleagues after the concise explanation and before Mahmoud Safi. Daas no longer appears in Tafsir listings or suggestions. Existing Daas and Safi book and ayah links open Grammar.
- Both detailed analyses and Safi’s الصرف, الفوائد and البلاغة now use ayah-specific excerpts and footnotes. Joint explanations can appear at multiple ayat. The reader and search indexer now read stored ayah sections directly. The one-time production migration preserved all original passages and verified each saved field before commit. A review of 59 possible gaps restored 25 Safi syntax entries, including 72:10–19 previously grouped with الفوائد. A further review linked shared clauses and oaths to 14 more Safi ayat, leaving 15 Safi and 5 Daas syntax gaps in the imported text. The repeated sentences at 21:100 appear once. See the [coverage review](docs/IRAB_COVERAGE.md).
- Admins can edit Arabic and footnotes inline in Grammar and Rhetoric. Saving refreshes the section cache and queues an individual search update. The original passages are read-only in the updated reader. Each production section now has its own ID and book association.
- The integrity audit found no duplicate explanations, empty sections, invalid ayah references or unmatched footnotes. Ten repeated headings contain distinct text. Missing sections are allowed.
- Rebuild the search index at release to replace the old document IDs with individual ayah results. Verified 18,145 unique results from the stored sections in memory across 6,890 source passages and checked all 7,307 Markdown footnote definitions. Inspected desktop and mobile screenshots. Eight browser tests and 27 server tests passed, including simulated inline saves, rollback and indexing checks. The client build and both TypeScript checks passed.

## 2026-12-29 · Equivalent search matches (`fe154c8a3ce2`)

### Prioritize books for equivalent search matches

- Results and suggestions use book priority before the indexed field and word position when word coverage, typo count, proximity and exactness match. This keeps a shorter chain from automatically placing an otherwise equivalent report first.
- All 44 search tests passed, including fresh builds and repeated settings updates. Verified 3,497 production hits across four queries. After deployment, the public page and suggestions for الأعمال بالنيات both began with Bukhari 1, Abu Dawud 2201 and Ibn Majah 4227. The API and reader passed health checks.

## 2026-12-29 · Reader links, crawler rules and browser titles (`29bcd7da16a6`)

### Exclude backend URLs from crawling

- Both hosts now exclude legacy reader, page, catalog, canonical contents, comment and like endpoints and the MCP transport. JSON and Markdown query options no longer override API exclusions. Public reading formats, downloads, Community images and MCP documentation remain crawlable. The reader API proxy supplies a missing noindex header for backend responses, and the MCP schema now sends noindex.
- Verified both hosts in a local production build. Checked the rules with the Cloudflare preamble against 665,194 sitemap entries and found none blocked. All eight crawler and legacy reader tests passed. Production API health and MCP schema responses sent noindex on both hosts. Fresh production robots files passed the same sitemap check, but Cloudflare still served the previous rules at both standard URLs during validation.

### Recover Community image links missing the API prefix

- Old image addresses now redirect to the media endpoint, which checks access. Replayed 54 distinct addresses locally and in production. 38 returned images and 16 remained unavailable to guests.

### Make browser tabs easier to distinguish

- Browser tabs and history now lead with the page, reference or search query, with the brand last except on the two homepages. Quran tabs put the translation or commentary immediately after the ayah reference. Mushaf and Practice retain non-Ḥafṣ reading names. Book chapters and introductions keep their numbers, dictionary entries keep the headword and gloss, and Community articles retain their authored titles. Notebook now identifies itself in the initial HTML. Sharing titles and page headings are unchanged.
- Introduction titles follow the numbered article as you scroll and return to the overview at the top. The Quran library keeps its title when the contents tabs load in development. Community moderation and reader errors have distinct titles. Shared notes use “Shared note” to keep the note heading out of browser history. Empty search queries no longer show empty quotes.
- Checked initial HTML and Chrome history, compared sharing metadata against the previous local build, and ran the client TypeScript check and browser tests for navigation, Back, reading changes, scrolling, reloads, a simulated shared note and mobile layouts. Local search returned HTTP 503, so search titles were checked on the error pages.

### Restore old Hadith outline links

- Old outline links now open the public book or the chapter destination used by its contents list. Reader options carry through. Hidden books and unknown chapters still return 404. Replayed all 87 distinct outline paths from December 22–29 locally against the live catalog. Each reached HTTP 200 in one redirect. All six legacy reader tests and the TypeScript check passed. In production, 55 destinations initially returned 503 while the HTML cache queue was full. All 87 reached HTTP 200 in one redirect on a sequential retry.

## 2026-12-29 · Search book priority (`c2a3eeb5486a`)

### Book priority for equally relevant search matches

- Search results and suggestions now put lower book ordinals first when relevance ties, before pagination or the suggestion cutoff. Book and author matches follow the same rule. Shared hadiths use the source book’s priority, or the first public placement when the source is hidden. Quran-first grouping and canonical sorting are unchanged.
- Existing indexes can use `npm run sync:search -- --book-ordinals` to update only book priorities and append the ranking rule. Add `--dry-run` to preview the count. Full builds and individual edits also carry the priority.
- All 44 search tests passed locally and on the staged release, including replacements triggered by admin item, virtual-note and grade edits. TypeScript checks passed. On production, targeted and bulk projections agreed with live ordinals for records, commentaries, introductions and both sharh sources. The first ten hadith results and suggestions matched for “prayer”, “mercy” and “الصلاه”.
- The incremental migration updated 765,337 book priorities and retained all 838,301 documents. After deployment, a follow-up pass repaired ten priorities lost to earlier writes. A second scan found zero outstanding changes. Local Meilisearch checks covered pagination, the suggestion cutoff, English relevance differences and Arabic phrase ties.

## 2026-12-29 · Reader updates and parallel builds (`486887f4e86a`)

### Parallel release builds

- With the updated `deploy-islamdb` helper, the API and reader install dependencies concurrently, compile their shared package once and then build concurrently. Logs show elapsed time for each phase. Older revisions retain the sequential build. A clean local deployment rehearsal took 33.5 seconds versus 37.3 seconds sequentially. Startup checks passed, a broken API was rejected and simulated failures in all four jobs stopped the release after both jobs in the affected phase finished.

### Add Similar Hadith search

- Editors can type Arabic or English hadith text and select a live suggestion by clicking it or using the arrow keys and Enter. Suggestions show the reference first and highlight matching words. Exact references return only matching records. Verified with read-only corpus searches, collection and grade filters, source exclusion, and Chrome tests at 390 and 1440 pixels using simulated saves.

### Icon focus and Tab navigation

- Closing Sunnah of the Day no longer forces focus onto the sun icon. Tab skips icon-only buttons and links, which remain clickable without a focus outline. Controls such as Search and Navigate rejoin the Tab order when their text labels appear. Verified in Chrome on phone and desktop layouts with keyboard navigation, dialog and drawer dismissal, scrolling, and resizing.

### Sunnah of the Day link color

- Arabic and English excerpts now match the reference link’s site accent on hover and keyboard focus. Verified both states in Chrome and visually checked both hover colors. All three reminder tests passed.

### Reading controls while scrolling

- Section menus, the Quran mode bar, reader headings and the reading footer fade together while scrolling and return after a 200 ms pause without moving the text. The main header, open menus, audio and grading controls stay available. The footer appears on individual books, reading pages, articles and paginated search results. Homepages, the library, feeds, profiles, writing, Notebook, account, settings, Help and admin pages reclaim that space. Verified with reader type checking, desktop and phone Chrome inspection and seven browser tests covering scroll position, footer visibility, text size, EPUB and pagination. The search pagination test used a simulated response because local search returned HTTP 503.

### Faster production reader builds

- Production builds skip Solid compilation for plain JavaScript dependencies, use Mermaid’s prebuilt browser modules and omit gzip size estimates. A clean local deployment rehearsal dropped from 49.8 to 40.8 seconds, including startup checks and rejection of a broken API. Reader type checking and four Chrome tests passed for notebook diagrams, Quran navigation, offline loading and asset cache headers.

## 2026-12-23 · Native Warsh highlighting (`acf02884bb91`)

- Warsh script uses berry text for word differences in single and dual Mushaf views. The native font, spelling, copying and passage tones are retained. Highlighting uses the aligned Uthmani reading differences and skips empty positions. If the comparison data is unavailable the native text remains readable. Verified the opening and imported pages, script switches, exceptional joins and omissions, and missing comparison data in Chrome. Confirmed the native font and berry text on page 1 in both production layouts and checked highlighted and unchanged words on page 3.

## 2026-12-23 · Mushaf readings and verification (`45f6f7afd6b9`)

### Switch Mushaf readings and scripts

- Enabled the admin-only scan comparison setting. The deployed API and reader passed health checks. Verified the public selector, Qunbul on pages 22 and 586, Rawḥ on page 211 and the two-page spread in Chrome. An anonymous comparison request returned HTTP 401.

- Corrected 147 entries on 139 pages, including the connected Ḥamzah wording at 22:45. Qunbul and Ruways retain ṣād with a small sīn in ṣirāṭ. Cross-checked the sīn variants at 2:245, 7:69, 52:37 and 88:22 against the 20 NQuran editions and inspected initial and medial placement in Chrome.
- Removed 8,317 highlights arising solely from tanwīn position or definite-article spelling. Word hints now describe the observed letter or mark change when a transmitted rule is unavailable. Verified nonempty explanations, sequential marker numbers and reading totals across all 12,080 page selections. All 235 Node tests, eight compiler tests and 13 Mushaf reading browser tests passed.

- Corrected 3,504 word entries in 723 stored page records. Khalaf ʿan Ḥamzah now shows the shaddah for assimilation without ghunnah on matching word pairs. Fixed a false highlight at 2:272, the verb order at 3:195, Abū Jaʿfar’s hamzah marks, Rawḥ at 10:21, Ruways at 20:33–35, and other wording and pronunciation differences. Checked scan markers across 6,720 draft pages, compared selected words with NQuran and inspected 14 examples in Chrome. Verified all 11,438 stored pages and all 12,080 reader combinations. Six compiler tests, 21 reader tests and TypeScript passed. The 12 draft readings retain their labels because scan alignment and rule review are incomplete.

- Single and dual Mushaf pages now show verse endings for the selected reading while links, notes, bookmarks and audio keep their Ḥafṣ references. Checked number continuity and word order across 604 pages for all 20 readings, switched through all readings on page 2 in Chrome, and inspected Qunbul in both layouts and Qālūn on mobile.

- Restored the production reading bar height by removing the extra reading selector margins. Compare scan now uses the same selected styling as the other modes. On mobile, the label shortens to Compare and the mode picker replaces the duplicate Mushaf icon. Verified the 56px bar and 43px switcher in Chrome at 1280px with comparison on and off, and checked navigation at 390px.
- At 81:24, al-Bazzī, Qunbul, al-Dūrī from Abū ʿAmr, al-Sūsī, Abū al-Ḥārith, al-Dūrī from al-Kisāʾī and Ruways now show a small blue ظَ above ض. Copying preserves the pronounced spelling, including al-Sūsī’s shaddah. Checked all 20 readings against the scans and in Chrome, inspected mobile, dual pages and concealed and revealed practice words, and added a browser regression test.
- Restored the dotless alif maqṣūrah under superscript alif in 1,290 imported words across Qālūn, Warsh, al-Bazzī, Qunbul and al-Dūrī ʿan Abī ʿAmr. Preserved other marks and removed spelling-only highlights such as Qālūn’s ضُحَىٰهَا at 79:46. Verified all 11,438 stored pages after updating 708 records, added regression checks, and visually checked page 584 in Chrome for Qālūn, Warsh and al-Dūrī.
- Fixed 80 unavailable scan comparisons found across 40 fresh random pages per reading. Use a central verse anchor and retry using the selected NQuran edition’s page index when verse numbering differs. Validate the requested page and all three image strips before display. Confirmed 2,400 JPEGs across 800 page selections, inspected a side-by-side image for each sampled page and tested the fallback.
- Corrected 313 reading entries in 270 stored records. Excluded false imālah matches on present forms of شاء and on الفحشاء without removing other rules, placed missing imālah marks, and restored sakt at 3:112 and Ibn Wardān’s connected yāʾ at 40:15. Verified all 11,438 stored records, checked 12,080 reading and page combinations, and repeated all 800 sampled selections in Chrome.
- Admins in Edit mode can select **Compare scan** in the single-page Mushaf. All 20 readings use NQuran images from the player, with no PDF fallback. Scans follow the Arabic lines, page and reading. Unavailable or mismatched pages show a retry option. Enable `upstreams.mushafComparison` in `settings.json` and restart the API. Missing or false disables access. Verified all three JPEG strips for every reading on page 587 and four readings on pages 1, 588 and 604. Confirmed anonymous requests return 401 and used simulated admin and flag responses in Chrome to check access, alignment, switching and scrolling.
- The ten riwāyah styles now share one Digital Khatt derivative, `riwayah.otf`. Updated both importers and the draft compiler. Compared 22 word samples covering all ten styles against the former fonts in Chrome with identical pixels. Checked the selected feature and colors on page 587.
- Hovering a highlighted word shows the indexed rule or a description of the written difference from Ḥafṣ. Identical spellings retain pronunciation rules. Removed 79 highlights caused only by equivalent encoding or stretching characters. Tested these cases and checked 12,080 page selections against the prepared data.
- Corrected 147 word entries across 95 stored page records in Juz 29 and 30. Removed stop-only imālah from eight positions during continuous reading while preserving applicable sakt. Restored missing imālah marks and Abū Jaʿfar hamzah substitutions, and aligned reading choices at 69:41, 72:19 and 74:33 with the source markers and word rules. Added regression checks and verified all 11,438 stored pages. Compared normalized letters against eight source editions and reviewed scan markers for the 12 drafts. On 75 draft pages the scan blocks did not align one-to-one with the words. All 860 local Chrome checks on pages 562–604 passed for reading selection, displayed and copied text, variant highlighting and word widths.
- Checked the 12 draft readings against Islamweb scan markers on pages 3–604 and the indexed Arabic word rules. Corrected connected forms, including consonant assimilation, pronouns, paired verb and noun changes, and the contraction at 40:26. The compiler now requires the named consonants to match across the word boundary before applying an assimilation rule. Removed inherited Ḥafṣ pause marks at 18:1, 75:27 and 83:14 from the other readings. The import changed 2,563 page records. Verified all stored records, ran five compiler tests, 16 targeted Node tests and the server TypeScript check. Scan markers locate possible differences and do not establish complete textual accuracy. Where the scan word counts differed, only changes supported by the word rules were applied.
- Preserved madd on isolated opening letters in the Abū Jaʿfar and Yaʿqūb readings. Corrected linked consonants, hamzah forms, verb choices and tanwīn, including قَوَارِيرًا مِّن in 76:16. Added regression checks for the opening letters in 36 and 44 and the two words in 76:16. Rechecked all 11,438 stored pages after updating 301 records. Used a second disjoint random sample of 40 pages per reading (seed 45180548121488) for Chrome checks, normalized full-text comparisons and review against available scan markers and word rules.
- Corrected linked readings such as Ibn ʿĀmir’s wording in 6:137 and the address in 7:149. The compiler preserves reviewed word forms alongside pronunciation marks, including both changes at 20:12 and 20:94 for Abū Jaʿfar. Multiword forms such as ءَالِ يَاسِينَ keep the original word reference. Removed duplicate مَا from display and copy at 2:181, 8:6 and 13:37 and corrected the inherited Ḥafṣ pause mark at 36:52.
- Checked the same 40 randomly selected Uthmani pages in all 20 readings in Chrome (seed 229957613180436). Verified text, highlighting, visibility and copy targets across 103,418 word instances. Compared normalized letters against the eight full texts and checked draft differences against the word rules and available Islamweb scan markers. These checks do not certify every pronunciation or diacritic.
- Restored the doubled lām in Uthmani relative pronouns for Qālūn and Warsh. In 2:6, ٱلَّذِينَ now appears in normal text. Checked the missing wāw at 9:107 and Qālūn’s madd differences remain distinct, verified 4,586 stored pages and tested 2:6 in Chrome across all seven imported editions.
- Switch among 20 riwāyāt across all 604 pages in single and full-screen Mushaf views. Eight readings use full editions or the existing Ḥafṣ text. The other twelve are labelled “Draft”. Their pages 22–581 use the Uthmani base with changes derived from word rules. Unresolved differences can retain the base text. Missing or mismatched records show an unavailable message. Switching keeps the current page, updates the URL and stops active playback. Audio remains a separate choice.
- Digital Khatt displays selectable text. On the opening spread, the reviewed differences use berry letters and blue recitation marks. Later pages highlight whole changed words and their marks, including spelling differences. Some pronunciation differences retain the spelling and show the rule on hover. These are aligned editions with the reader’s ayah numbering and pause signs. They have not been independently proofread throughout. Indo-Pak is limited to Ḥafṣ and the existing Warsh script to Warsh. Copies use the selected variant.
- For offline review, `node --import tsx scripts/match-riwayah-sources.ts <qiraat.json.gz>` matches Quranpedia quotations to the 560 draft pages. It identified 3,639 unique normalized matches, 58 approximate matches, 63 ambiguous matches and 315 unmatched quotations. No candidates are automatically imported. The review index combines notes from 604 pages with 29,673 word rules and admin edits. It found 10,153 candidate words. Ambiguous quotations and additional readings do not automatically alter Quran text or the selector.
- To populate MySQL, run `node --import tsx scripts/index-qiraat-variations.ts`, `python3 scripts/build-riwayah-fonts.py`, `python3 scripts/prepare-riwayat.py <download-directory>`, `python3 scripts/prepare-reviewed-riwayat.py` and `node --import tsx scripts/import-riwayat.ts`. Use `--existing-only` to require a matching edition for every row without creating a table. Use `--drafts-only` to refresh only the 6,720 draft records in a separate edition range. The importer skips identical rows and checks matching edition IDs before updating drafts. The opening pages and Juz 30 use Islamweb comparisons and Qira’at notes. Run `python3 scripts/riwayah-review-report.py` to list unresolved rule applications in `var/qiraat-review/spot-checks.csv`. The Python scripts use fontTools. The alignment script documents the Quranpedia downloads. The initial import used the 2026-12-22 edition. Each page is checked against the current word anchors before rendering.
- Ran `node --import tsx scripts/check-riwayah-pages.ts --database` to check all 12,080 page selections and compare 11,438 stored pages with the prepared data. The production reader still runs the earlier release. Inspected Chrome on pages 22, 301–302 and 581. The 12 reading browser tests, 16 targeted Node tests, five draft compiler tests and both TypeScript checks passed. The separate Warsh-script alignment matched all 6,236 stored verses after whitespace normalization, including seven exceptional boundaries.

## 2026-12-20 · Quran Dictionary (`d9ad5b8f873b`)

### Definite article before lām

- In Corpus analysis, Word parts now shows ٱلْ + لَيْل and preserves earlier prefixes such as وَ + بِ. Stem retains the case ending, as in لَيْلِ. The display correction leaves Quran text and source records unchanged.
- Checked all 77,429 numbered corpus positions. Only the 91 affected occurrences across 11 lemmas changed. Inspected ليل and لغو on desktop and the mobile Study lookup in Chrome. Both TypeScript checks and 48 unit tests passed.

### Quran Dictionary lemma links

- Opening الليل now leads to لَيْل (“night”). The noun has 82 occurrences and the time adverb has two, with separate tabs and links. Word pages, lookup dialogs, suggestions and global search use the lemma and its short gloss. Original forms and their definitions remain available.
- Updated 741 readings across 716 base spellings where the corpus supports a prefixed form and the bare spelling is safe to use. Existing readings keep their original links as aliases. The reader recognizes copied vocalized headings and refreshes cached dictionary data.
- Checked all 5,243 previous corpus reading links and all changed headings. Verified counts and highlights for 5,244 pages including the vocative prefix with `npm run check:dictionary`. Inspected the desktop page and mobile Study dialog in Chrome. Both TypeScript checks, 47 unit tests and 38 browser tests passed. Confirmed the production API and reader health checks, the public 301 redirect from الليل to ليل, the time-adverb tab and the corrected breakdown on desktop and in the mobile Study dialog.

## 2026-12-20 · Quran Dictionary (`fd7a99137338`)

### Direct Quran Dictionary links without shadda

- Direct links such as [تدبر](/quran/dictionary/تدبر) now open [تدبّر](/quran/dictionary/تدبّر) when a single verb matches and the unmarked spelling is available. Existing spellings and ambiguous lemmas keep their previous behavior. Search, linked āyāt and word lookups use the same reading. Updated the dictionary cache version.
- Checked all 94 additional redirects, canonical titles, first search results and āyah lists. Verified all 77,429 numbered Quran positions and the existing spelling conflicts. Both TypeScript checks, 46 unit tests and the full suite of 41 Chrome tests passed. The browser tests wait for the reader to accept typing before searching. Confirmed the deployed API and reader revisions, the public تدبر redirect and four āyāt, the separate noun ظُلَل and the heading for كبّر on the live page and mobile dialog.

## 2026-12-20 · Quran Dictionary (`49590ba372de`)

### Quran Dictionary verb headings and lookups

- [كبّر](/quran/dictionary/كبّر) now shows كَبَّرَ and “to magnify” on the word page, in the browser title and in the lookup dialog. [ظلّل](/quran/dictionary/ظلّل) shows ظَلَّلَ and “to shade”. Search, suggestions and MCP use the same headings. The alphabetical index, verse examples and individual forms retain the Quran spellings and their translations. Editing a heading leaves the source form intact.
- Added 390 verb headings with short editorial English glosses, matched by the Quranic Arabic Corpus lemma, root and part of speech. These entries cover 3,036 word positions. Another 166 entries now redirect from inflected spellings to canonical paths. Shared spellings keep separate readings and existing links continue to work. Refreshed the dictionary cache version. The Quran text and corpus tables are unchanged.
- Verified all 390 entries against their previous forms and āyāt, all 166 redirects and canonical titles, and coverage of all 77,429 numbered corpus positions across 5,244 pages. Inspected the desktop page and mobile lookup from 74:3 in Chrome. Checked Arabic and English searches, MCP and isolated inline edits. Both TypeScript checks, 46 unit tests and 41 Chrome tests passed. Verified the public title, search result, four highlighted āyāt and mobile dialog for كبّر, the redirects from فكبر and مكنا, and both running service revisions.

## 2026-12-20 · Quran Dictionary (`4180aedd67f6`)

### Quran Dictionary word forms and grammar

- Forms with the same Quranic Arabic Corpus lemma and part of speech now share one dictionary page. For example, بجهنم opens جهنم with 77 occurrences across 39 surahs. Distinct definitions and notes appear inline under their respective forms. Counts, highlighted āyāt and linked examples follow the selected reading.
- Search, suggestions and the alphabetical index identify grammatical readings. Tabs on the page and in the lookup dialog switch between readings such as the noun and verb وهن. Study, Tafsir and Mushaf links use the corpus position to select a reading. The compact analysis credits the Quranic Arabic Corpus and shows the stem, lemma, root, grammatical features and example āyāt. MCP word lookups also return the source, forms, analysis and canonical links.
- Corrected three dictionary mappings so ما سمعه, ما تبين and ما جاءك resolve through the verbs. The Quran text and corpus records are unchanged. Updated the reader cache revision and staged release check.
- Verified all 77,429 positions and 5,254 dictionary destinations, both TypeScript checks, 33 automated dictionary tests and 18 Chrome tests. Inspected the pages, suggestions, tabs and modal at desktop and mobile widths. The dialog test waits for pointer input before clicking and passed ten consecutive runs. Verified the public redirects, highlights, Study and Mushaf links and tab switching in desktop and mobile Chrome after deployment.

### Quran Dictionary imports

- The importer now requests the exact joined keys used for lookup, prioritizes missing corpus forms after saved entries, and recognizes decomposed filenames on macOS. Twelve alternate spellings require matching occurrence counts and āyah references during import and publication.
- Verified the full import against all 77,429 corpus positions. The publisher compared all 14,915 saved entries without writing changes, and the reference checks rejected deliberately mismatched āyāt.

## 2026-12-20 · Quran Dictionary (`12a1ebc2d86c`)

### Quran Dictionary definitions across releases

- Word pages, lookup dialogs, search and MCP now read published definitions from MySQL in production. This restores the missing explanations, morphology and commentary for وهن and other words on clean releases. Search reads details in batches, and refreshed cache versions replace earlier partial results.
- Run `node --import tsx scripts/publish-quran-dictionary.mjs` to validate a completed local import. Use `--save` to insert missing entries and verify the transaction or `--verify` to compare without writing. Existing entries are preserved. The production deployment check rejects a corpus-only response for وهن.
- Verified both production services, the public page for وهن with both āyāt, five scholarly views and the benefit, and ten other live definitions. All 35 focused tests passed, along with TypeScript and simulated complete and incomplete release checks.
- The data backfill added 32 joined forms and 12 forms matched by spelling and āyah. Verified 14,915 published records against their downloads, including alternate spellings. Of 14,911 distinct corpus forms, 14,908 now have detailed entries. The phrases ما سمعه, ما تبين and ما جاءك retain their corpus glosses and references. Checked all 47 previously incomplete forms on the public API.

## 2026-12-20 · Qiraat Rules (`ed60cc2804ba`)

### Qiraat Rules in Study and Translations

- Restored the missing Qiraat Rules tab on 2:44 and other ayat with readings. Each range now loads from MySQL in one ordered query with a fresh cache version. The reader no longer depends on per-ayah files in the release directory. Ayat with no recorded variants still omit the tab.
- Run `node --import tsx scripts/import-quran-qiraat.mjs` to import SurahQuran into `quran_qiraat_rules`, or append `--from-json var/qiraat` to migrate the previous export. The importer checks canonical references and verifies every saved reading before committing.
- Verified a clean build without the old files against all 6,236 ayat and 29,673 word readings across 114 surahs. All 28 Quran tests passed, including ordered ranges, empty ayat and missing rows. Verified all three 2:44 readings in Chrome on the live Study and Translations pages and confirmed the running API had no per-ayah files.

## 2026-12-19 · Unified hadith search (`3b65e36d623a`)

Deployed the search code to the production API and reader. The full index rebuild is a separate operator step and was still pending at deployment. All 26 search tests passed on the release candidate. Verified both running revisions and checked the public health endpoint, reader, Riyad 1 and catalog suggestions.

- The rebuilt Meilisearch index stores each source report and its grades once, with every public collection number. [Bukhari 1](/bukhari:1) and [Riyad 1](/riyad:1) open their own reader pages from the same search document. Shared text leads to the source. A match in an Arabic or English note leads to its collection entry, including when Meilisearch corrects a spelling mistake. Mixed book filters search only the selected books’ notes. Hidden Misc sources retain only their public links. The admin source picker still finds original footnotes.

  Search, autocomplete and MCP recognize lettered and hyphenated numbers and Arabic digits. An exact number takes priority. If the printed number has no standalone entry, search follows the reader to the first variant, such as [Riyad 945a](/riyad:945a). Autocomplete shows one suggestion for that destination. Searches restricted to commentary or articles can still find citations in the text.

  When upgrading, run a full `npm run sync:search` and switch the API and writers together. Bulk builds, manual reindexing and admin saves reload every public placement of an affected report. Each number keeps its own Arabic and English fields, formatting and blank values. Collection refreshes clear deleted links. Reindexing a moved placement updates both source reports. Grade backfills change only grades. Search caches use new keys and pagination no longer fetches earlier pages to remove duplicates.

  Compared all 33,412 linked placements and both note fields with MySQL after a local Meilisearch build. The affected subset used 26.8% less index space, with 25,586 documents instead of 58,813. A manual Riyad scan matched all 2,575 source documents. Verified a sample index swap, moved and deleted links, grade backfill and simulated admin edits to notes, text and grades. Checked reader grades, bilingual searches for Riyad 99, Bukhari 4949 and Riyad 945a, mixed filters, pagination, typo correction and the source picker. The build and all 24 search tests passed.

- Full rebuilds report confirmed document counts and show the task ID during long waits. On a volume with limited space, `npm run sync:search -- --drop-first islamdb_v1` checks the configured name, rebuild lock and first staged batch before deleting the serving index. Search can be down until publication. The default rebuild keeps the old index until the swap. Verified both modes and a sample build on a disposable Meilisearch instance. Empty input and a failed first batch preserved the serving copy. Tested rejection of a mismatched name, a busy lock and a failed readback.

  `npm run sync:search -- --status` identifies an admin job holding the index lock. Add `--wait-for-edits` before the rebuild options to wait for that job. Other writers still block a second rebuild. Confirmed the live lock owner for the Riyad commentary update and tested status, waiting, lock acquisition and refusal to queue behind another writer.

## 2026-12-14 · Embedded reader API URLs (`014e2f6`)

Hadith reports and the reader’s browser cache now embed complete API URLs in server-rendered HTML. This removes two sources of nonexistent page addresses seen in Search Console, including `/reader/hadith/ahmad/similar/25959` and `/pages/shuab?view=canonical&topic=call`. Existing cache keys and saved Similar Hadiths expansion state remain compatible.

Verified with a local production build, TypeScript and seven browser tests covering the embedded URLs, browser cache requests, Similar Hadiths loading and retries, mobile and desktop expansion, and domain-specific sitemaps.

Verified in production on all nine Hadith reports sampled from Search Console and the cache manifests for Shuab, Quran 15:43 and Iji 73:1–19. Two Similar Hadiths requests and all nine manifest requests returned HTTP 200 with valid JSON. Both domains passed API health checks and retained their temporary page redirects.

## 2026-12-14 · Direct Quran links (`ffbe419`)

Quran links from the Hadith site now open directly on quran.islamunlocked.com. The reader uses the same domain rules for navigation, book catalogs, search results, guides, Community links, published citations, structured data and Atom entry links. Existing cross-domain page redirects remain temporary (HTTP 302).

Verified locally with both production hostnames. All 314 Quran links across the tafsir, translation and Mushaf catalogs and all six Quran entries in the sample Atom feed pointed to the Quran domain. Checked catalog JSON-LD, an older article’s verse links and the redirects. Followed a tafsir book link in Chrome at 390 and 1280 px and verified its canonical URL. The 12 domain and metadata tests, reader host and publication worker tests, production build and client TypeScript check passed.

Verified in production after deployment. All 314 catalog links, 82 structured book records and six Quran links in each public Atom feed pointed to the Quran domain. Quran 15:43 and Iji 73:1–19 declared their Quran URLs as canonical. Checked HTTP 302 redirects in both directions and API health on both hosts.

## 2026-12-14 · Domain-specific sitemaps (`a6d15dd`)

The Hadith and Quran sitemap indexes and recent-update feeds now list pages for their own domain. Old Quran sitemap submissions for pages 1, 3 and 4 permanently redirect to the Quran sitemap index. A tafsir sitemap requested on the Hadith domain redirects to the Quran domain. Verified with HTTP regression tests against the local reader using both production hostnames, the single-host sitemap discovery test and the client TypeScript check.

Verified on both public domains after deployment. All 63 Hadith and 59 Quran index entries and all 4,142 recent-update URLs matched their intended domain. The three legacy Quran sitemap addresses returned HTTP 301 to the Quran index, and the Nasafi sitemap redirected from Hadith to Quran and returned HTTP 200.

## 2026-12-11 · Reader updates (`25dc56d`)

The selected Quran search sort tab now matches the contents tabs, with a single bottom border when hovered. Verified both Relevance and Quran order in local Chrome at 390 and 1280 px and checked the Quran contents tabs at both widths.

A failed Library or Quran search now opens a dedicated error page with the submitted query, **Try again** and **Edit search**. Retrying preserves the search scope and filters. Direct visits return the upstream error status and request no caching. Verified both routes in local Chrome at 390 and 1280 px, including a simulated 503, a successful retry and a successful search with zero matches.

The temporary SQLite reader-response budget drops from 8 GiB to 2 GiB. An over-budget cache starts trimming on ordinary temporary fills, including first visits that skip admission. SQLite can reuse the freed pages. Verified eviction behavior in the server tests.

On screens up to 800 px wide, the site menu opens from a button at the far right of the header. The Quran reading bar places its compass button directly below it. Both buttons have 44 × 44 px tap targets.

Verified in local Chrome at 320, 390 and 800 px and checked the desktop layout at 1280 px. At 390 px, opened and closed both drawers on Quran Study and the site menu on Books.

Qurʾān and hadith share images now use the shared live Markdown editor directly on the card. Verse references use Markdown superscript, and PNG exports render the formatted passage, including nested bold highlights, subscripts, lists and paragraph breaks. Markdown editors show line numbers only in notes, articles and posts.

Verified locally in Chrome at 390 px and 1440 px on Qurʾān 62:10. Checked the focused editor and exported PNG, including superscript and subscript, and tested retained edits, bilingual cards, both export sizes, three Qurʾān scripts and line-number visibility in note, article, post, source and reply editors.

Library, Quran and Mushaf searches now start catalog and Meilisearch lookups together. The dropdown shows catalog matches first and silently appends indexed suggestions with new destinations, even after ten catalog matches. Keyboard selection stays in place and late replies from a previous query are ignored. Suggestions skip unused facet counts and pagination lookahead. Single-word excerpts in suggestions and submitted results stop scanning once the visible excerpt is complete.

Verified locally in Chrome at 390 px and 1280 px with the live index. Browser tests cover delayed replies, duplicate destinations, keyboard selection, submitted Quran searches and Mushaf and Tafsir navigation. The search and Meilisearch tests, both TypeScript checks and a before-and-after comparison of 112 excerpts also passed.

Revising a heading introduction now saves its text and refreshes the introduction, dependent pages and search records. Hadith edits preserve cached Quran script and edition-text responses. Ayah edits still refresh them. Search results and suggestions revalidate and pick up completed index updates even if someone searched while indexing was underway. Starting a similar-hadith scan keeps the reader cache warm. When the scan replaces candidates, it records a recoverable refresh for the source report and both old and new matches.

Verified locally with cache, indexing and HTTP validator regressions, the full server test suite, and the root and client TypeScript checks.

The full TypeScript check now accepts the shared Hadith and Quran brand configuration. Verified locally with the root and client TypeScript checks and the reader host redirect tests.

Using “Revise Arabic and English” on one hadith now refreshes the edited report and its dependent pages and search records. Unrelated Hadith and Quran pages keep their cached responses. Verified locally with a regression covering the revision action, the source report, a virtual copy and an unrelated warm page, and with the cache and search-index tests.

Opening the Quran domain homepage redirects to `/quran` on the same domain. The Hadith navigation links still open the Hadith homepage. Verified locally with the Quran hostname that the root returns HTTP 302, `/quran` returns HTTP 200, and the header and menu point to the Hadith domain. Regression checks cover query strings, fragments and the Hadith homepage.

The reader now reserves space for the masthead and Sections or Headings bar on first paint. The server-rendered passage stays visible while the controls start. If startup takes longer than 180 ms, the existing masthead progress line appears and clears when the reader is ready. Readers who prefer reduced motion see a stationary line. Verified Bukhari 1 and §2.3 in Chrome at 390 px and 1280 px with delayed startup scripts. The passage stayed mounted at the same vertical position. The browser regression tests and reader TypeScript check passed.

Unmatched site URLs open the shared Page not found screen, with the suggested destination alongside the explanation on desktop and below it at 700 px and narrower. A missing book reference links to its chapter or contents. Unambiguous spelling corrections cover all six book collections, retain verified passages and Mushaf editions, and suggest the intended Help, Community, Notebook, Bookmarks or Settings destination. Invalid juz and manzil numbers return readers to the Quran or their selected work. An ayah entered as a missing study section offers the verified ayah. Missing EPUB titles now return HTTP 404 with a recovery link before the download starts.

Verified in Chrome at 390 px and 1280 px. Direct and in-page visits to `/t` reach the catch-all. Browser regression tests check six missing book references and nineteen cross-site recovery cases, including each suggested destination and the original HTTP 404, 410 or 416 status. Also opened the Nawawi EPUB and verified a rendered page.

A non-Quran book link with an extra `/quran` prefix now opens the corresponding book or passage. Verified locally that `/quran/tirmidhi/2/17` redirects to Tirmidhi section 2.17, that in-page navigation preserves the query and fragment, and that translation, tafsir, Mushaf and unknown aliases receive no prefix correction.

The book reader keeps the current passage in place when an earlier section loads above it, including when a repeated chapter title disappears or action controls finish loading. Opening Reflections from the reading toolbar also keeps the page in place. Verified in Chrome at 390 px and 1280 px: opening and closing Headings and opening Reflections moved the passage by 0 px, prepending Bukhari §2.2 shifted the existing passage by less than 1 px, and scrolling across the first two Nawawi chapters in both directions moved the page by the wheel distance. Added a browser regression test for delayed layout during a prepend.

## 2026-12-11 · Retire the optional reader index (`5e1130d`)

Reader pages, search-result details and homepage reminders no longer read or publish a separate Meilisearch reader index. The two reader-index warmup commands have been removed. SQLite still caches responses, and the main Meilisearch corpus still serves search. Verified the server type check, server tests and matching response data in a production-host comparison of 32 reader URLs and six searches. After deployment, Meilisearch deleted the 246,215-document reader index and the volume recovered 8.44 GiB. Verified Hadith, Tafsir, Sharh and submitted search responses in production.

## 2026-12-10 · Reader cache and indexing (`e32f12a`)

Cold reader requests now collect background Meilisearch writes for one second and submit queued reader parts and row projections together. This reduces indexing tasks during bursts while readers receive their data immediately after the source load. Explicit prebuilds still wait for indexing to finish. Verified locally that three concurrent cold reads returned their reports and published one three-document task, alongside the reader index validity and commentary tests.

Opening a reader page from search can return its data while the SQLite cache writer is backed up. Cold page and search requests can load from the source, with up to four extra loads per process. Completed responses can publish to the cache in the background within the existing memory budget. Verified locally with a blocked writer, the Riyad 8/45 page and search cache identities, concurrent reads, and subsequent cache hits.

Verified on ubuntu-server03 after the staged API and reader checks passed. Both running processes reported the release revision. A fresh Riyad search returned seven results in 0.96 seconds and a repeated search took 0.01 seconds. Opening Riyad §8.45 from those results in Chrome displayed the chapter in 1.73 seconds.

## 2026-12-09 · Production release (`stable-2026-12-09`)

The README now groups cache behavior by content and explains how the reader uses Meilisearch on a SQLite miss. Verified the documented retention periods, limits and request behavior against the shared policy and the browser and server handlers.

## 2026-12-08 · Commentary reader cache optimizations (`c347cf3`)

Verified the production API and reader running this revision. Mokhtasar 2:255 and Ibn Hajar on Bukhari 1 both returned HTTP 200 with commentary in HTML and JSON. Public HTML time to first byte measured 1.00 s and 2.03 s on initial cache misses, then 428 ms and 456 ms on confirmed hits, respectively.

## 2026-12-08 · AdSense preview and commentary reader indexing (`c347cf3`)

### Preserve the Hadith library during AdSense page capture

Google’s AdSense preview crawler now gets the server-rendered page without starting the interactive reader. Embedded copies without a reader URL also keep their original content. In the signed-in preview, the captured HTML already contained the client exception before Google added its example ads. Verified the crawler identity in production access logs and reproduced an invalid-base-URL exception by loading the production page into a blank browser document. Five local Chrome checks passed for crawler capture, both embedded document types and normal library navigation at phone and desktop widths. The reader TypeScript check passed. After deployment, refreshing the signed-in AdSense mobile preview showed the Hadith library, its book shelf and Google’s example in-page ad.

### Serve tafsir and Sharh passages from the Meilisearch reader index

Local tafsir pages share one document for the single-ayah and authored-range forms of a passage starting at the same ayah. A passage can survive unrelated edits, and incomplete search batches fetch only the missing tafsir or verse rows from MySQL. Sharh passages share heading context, commentary choices and navigation sequences. Operators can prebuild individual passages, a book or all local works of either type with `index:commentary-reader`.

Verified seven HTTP requests against an isolated Meilisearch instance after catalog initialization. Four tafsir requests dropped from seven MySQL calls each to zero. Three Sharh requests, including heading and narration commentary, dropped from five each to zero. All seven JSON payloads matched the authoritative reader. Verified edit invalidation, invalid-range rejection, Sharh pagination, partial index batches and MySQL fallback with Meilisearch unavailable.

Sharh edits now evict affected outlines and contents from browser storage as well as the server cache. Temporary data reused from SQLite or an in-flight Meilisearch reader build carries its original expiry into the enclosing response. A tafsir request for an uncovered ayah builds its requested verse range once. Verified both Sharh edit types against Chrome IndexedDB, distinct overlapping Qurtubi requests without commentary, and expiry propagation across concurrent reads. All 65 server tests, the server build and the client type check passed.

### Reduce repeated work when opening a tafsir passage

For tafsir works stored in IslamDB, the reader uses one ordered chapter list to load the commentary, find the first ayah, and build both navigation links. With an empty local cache, five passages from Qurtubi, Mokhtasar and Ibn Kathir each used five cache lookups, down from seven or eight. Their full JSON responses matched byte for byte, including navigation at the opening invocation and the end of the Quran. All 64 server tests and the server TypeScript check passed.

## 2026-12-08 · Reader cache policy v2 (`860b858`)

Verified the running API and reader revision on the production host and checked nine public routes across HadithUnlocked and Quran. Ayah, passage, Mushaf page, hadith and daily Sunnah JSON returned the expected cache headers and HTTP 304 on conditional reads. Settings returned `no-store`. The rollout retired the previous policy’s reserved SQLite entries in batches before activation.

### Match the reciter picker to the Mushaf translation picker

On Mushaf and Study, the headphones icon opens the same native dropdown used for Mushaf translations. The list shows the current reciter and respects disabled reciters. Verified both pages in Chrome at desktop and phone widths, including keyboard selection, preferred and disabled reciters, and changing the Mushaf translation.

### Rename the browser database to islamdb

On first use, the reader migrates IndexedDB from `islamdb-study` to `islamdb` on the same browser origin. The transfer includes notes, notebook state, review attempts and current reader-cache data. The reader retires the previous database after the new database commits. The offline shell uses the requested page’s analytics stream so a saved Quran page can reopen without a reload loop. Verified fresh installs, migrations from native versions 40, 50 and 60, and offline reading in Chrome.

### Apply the reader cache policy by content

Edit [the JSON policy](shared/cache-policy/reader-cache-policy.json) to change cache assignments. The API and reader import and validate version 2 of the policy directly. The shared shell, bookshelves, contents, Quran text, default translation and audio metadata use reserved JSON. The shared Sunnah rotates daily. Public article lists reserve the latest ten entries, and Blog interaction controls fetch current account state separately. Account data and editor reads bypass shared storage.

IndexedDB now groups saved reader responses by the exact policy key in the `pages.contentPolicy` index. Existing version 5 offline entries gain their key on the next successful read or validation. Verified upgrades from native IndexedDB versions 40 and 50 to 60, retention of personal notes and reviews, and the Quran metadata key on stored responses.

The `else` policy gives other cacheable public reader data and eligible anonymous HTML one hour in the browser HTTP cache and up to three hours in the server LRU. Chrome served repeat JSON and HTML reads with zero network bytes. Server tests verified three-hour expiry and eviction of the least recently used entries. A successful page flush refreshes that page’s temporary JSON and reloads its clean URL. After an editor saves a change, the visible reader content refreshes from the server. Verified both refresh paths in Chrome with its HTTP cache enabled. All 38 focused browser and HTTP tests passed, including a check that flushing one hadith preserves the neighboring hadith’s browser cache. The browser upgrade clears previously stored reader pages while preserving notebooks and review data. Versioned application assets and stable static files send separate CDN freshness headers.

Catalog pages now share one stored list per collection, and overlapping audio selections share one timing track per reciter and surah. Empty catalog pages and unsupported outline variants no longer consume reserved slots. Source edits invalidate device copies of alternate scripts and the daily reminder. Rendered pages and device caches track the same publication and catalog dependencies as the API, including when a list is empty. A withdrawn cache permission or a denied read removes the old device copy.

Verified both production builds, the reader type check, 64 server and Quran review tests, and 27 focused browser and HTTP checks. Across the full site run and targeted reruns, 360 of 382 browser-suite cases passed. All 22 remaining failures also occurred on the pre-refactor build. Compared catalog and audio payloads before and after the change and confirmed one reserved SQLite entry per source. Chrome verified one-request eviction on successful, empty, denied, deleted and conditional responses, and reopened a saved translation table of contents after disconnecting the network. Route tests cover each retention class, CDN asset headers, both article lists, and the separation of public Blog cards from private interaction state. Checked retention and cache headers on 20 local API routes, both ten-entry article lists, HTML cache misses followed by hits, and CDN headers on served assets. A scoped article invalidation refreshed both lists and preserved an unrelated shell entry.

## 2026-12-08 · Stable reader release (`7a3e6cd`, tag `stable-2026-12-08-2`)

### Enforce current API permissions and protect comment author details

Hadith reflections and Blog comments now require the original account ID for editing and deletion. A historical comment without an owner ID cannot be claimed by email. Public comment responses include the display name and avatar and omit the account email, sign-in provider and account ID. Email-shaped display names use the existing Community member fallback. Older sign-in tokens establish identity while Community admin actions check current membership. Editor requests that bypass the reader cache require current administrator access.

Verified locally with synthetic accounts that guests receive HTTP 401 for protected operations, other accounts receive HTTP 403 for comment deletion, and a revoked role loses Community admin access. Checked public comment fields and avatars, owner permissions, ordinary public reads and administrator access to editor reads. All 62 tests and the server TypeScript check passed.

### Return consistent access errors for protected API operations

Guest requests for Community post editing and moderation data return HTTP 401. Public Community reads accept both GET and HEAD. Billing and translation requests that require an account check sign-in before feature availability. Admin-only translations verify current membership and return HTTP 403 for signed-in readers without access. Notebook, content-item bookmarks, likes and comment writes share an account check that distinguishes rejected credentials from session-store failures.

Verified public reader data and personal endpoints through the local HTTP API, and confirmed in Chrome that the moderation page still offers its sign-in button. All 59 tests and the server and reader TypeScript checks passed, including regression coverage for guest writes, private reads and signed-in role denial.

### Show friendly access pages and require sign-in for filtered Community links

Logged-out readers opening a Community wall URL with any tag, category, or activity-type filter receive HTTP 401. The unfiltered wall and its pagination remain public, including an explicit “all” activity type. Readers with an existing session receive a secure, HTTP-only Community navigation cookie when their account session refreshes. The reader verifies it against a current session and logout revokes it. The 401 and 403 document pages show the reader logo, a short explanation and a button to open the reader. Neither page reloads or offers a retry.

The [Nginx host patch](docs/nginx-community-filter-load.patch) serves anonymous filtered wall requests at the edge on both reader domains and preserves API error bodies and the existing 503 retry page. Deploy the API and reader together before applying the host patch. Copy the three files from [access-errors](client/public/access-errors) to the matching directory under the Nginx public root. Existing signed-in browsers visiting a filtered bookmark as their first request after rollout can open the reader to refresh their session.

Verified guest GET and HEAD, authenticated navigation, single-tag and activity-only access checks, public browsing, cookie clearing and revoked-session rejection. Checked the 401 and 403 pages in Chrome and tested Nginx status codes, cache headers and API response bodies on a private listener on the production host.

### Require sign-in for Blog archive filter requests

Logged-out readers can browse the Blog and page through articles. Existing links with tag or category parameters show the full archive. The Blog archive API now uses the Community feed’s sign-in check and returns HTTP 401 for guest tag, category and activity filter requests. Verified both activity parameter names, repeated tags, category, and two pages of five distinct articles through the local API. Updated the Community regression test to verify the current guest and signed-in behavior.

### Resolve dependency advisories and install-script warnings in release builds

The API audit dropped from eight high-severity packages to one after updating ZIP handling, HTTP requests, HTML sanitization, YAML, Markdown, email and image processing. The reader's critical `cross-spawn` and low-severity `minimatch` findings are resolved. Both installs still report `tar@7.5.24` through native build tooling. The patched 8.x release cannot accept the extraction streams those tools use.

Both packages now record install-script decisions, with approvals pinned to the reviewed versions. Clean installs passed with `--strict-allow-scripts`. Both production builds and staged health checks passed. Verified the reader type check, email recipient normalization and message generation, and a Sharp PNG round trip. Of 58 automated tests, 57 passed. The Community filter capacity test also fails with the original dependencies because it expects HTTP 503 from a signed-out request that returns HTTP 401.

### Build the API and reader from the relocated cache policy

Both builds now read [the policy in its new directory](shared/cache-policy/reader-cache-policy.json), including when bundling the offline service worker. Verified both production builds, the API startup import, and the reader type check locally. The active cache settings match the original file.

### Keep the reader on the same passage while sharing

Arrow keys stay within Share and Share Image. In Chrome, all four arrows kept the same hadith open in both dialogs. The image size slider and text cursor responded to arrow keys, and reader navigation resumed after closing the dialog.

### Reserve Community feed filtering for signed-in readers

Logged-out visitors see the full public feed at `/community`. The feed hides its filter controls and shows article tags as text. Signed-in visitors can use the controls and follow tags. Direct filtered feed API requests require sign-in and return HTTP 401 before any database work.

Verified in Chrome at 390 px and 1440 px that a logged-out feed loaded a public article cover and author avatar. A signed-in test session opened the same URL with the requested category and tag applied. Checked public pagination and signed-in filter predicates in the API regression test.

### Show Khattab first on the Quran translation shelf

The Quran home and translation catalog shelves follow database ordinal order. Khattab has ordinal 1, followed on the shelf by Bridges and Taqi Usmani. Both shelf responses use a new cache revision. Verified all 11 shelf entries against the database on both API routes and checked the Quran home shelf in Chrome at desktop and phone widths.

### Serve warm reader data while cache maintenance waits

The public reader API now returns an existing body and its ETag immediately when the cached body predates validator storage. Each process can backfill one validator at a time and only saves it if the same body and revision still own the cache key. LRU access times accumulate together while the previous update waits for SQLite. Browser warmup waits for the page load and an idle opportunity, and checks the configured navigation and catalog keys in one IndexedDB query.

Verified locally with 24 concurrent warm API cache reads and a 500 ms writer hold. The deployed implementation took 507 ms to finish the batch and the revised implementation took 2 ms. All 58 server and Quran review tests, the browser static-cache test, the reader type check and both production builds passed.

## 2026-12-08 · Homepage availability release (`ddd1d39`)

### Keep homepage content available during cache pressure

The Hadith homepage serves its shelves and articles before the browser requests the rotating reminder. The reminder still uses its existing LRU and retry control. The Quran homepage and other pinned reader data and HTML now have reserved writer capacity for cache fills and publication. A full ordinary writer queue can still admit a cold static homepage and retain it for subsequent visits. Static and ordinary work take turns on the same SQLite connection. If static work itself saturates admission, the Quran homepage can render directly from its public data.

Verified with the local production build. The Hadith homepage returned its shelves with the reminder service unavailable. With a SQLite writer lock and 36 competing document requests, the cold Quran homepage was admitted, returned HTTP 200 after the lock was released, persisted in a static slot and served a subsequent HTML cache hit. All 58 server and Quran review tests, the reader type check, both production builds and three homepage browser tests passed.

## 2026-12-08 · Reader cache performance release (`0827ed4`)

### Keep reader cache bookkeeping proportional to recent visits

The shared SQLite writer now updates LRU timestamps by looking up each recently read key directly. The previous query visited both full cache layers for each batch, delaying other cache writes under traffic. In a read-only check against the production database, selecting 32 touched entries completed in 0.36 ms. The previous plan exceeded a 350 ms cutoff. Both production builds and all 57 server and Quran review tests passed locally.

## 2026-12-08 · Nginx restart page (10-second retry)

Both reader domains now present a ten-second automatic retry after an upstream timeout or unavailable connection. The countdown and HTTP `Retry-After` header agree. Chrome verified that a second 503 starts another ten-second countdown and the manual retry still works. The [host patch](docs/nginx-reader-restart-retry.patch) was applied to the active Nginx configuration and error page. After Nginx reloaded, public requests to both homepages returned a 503 with the ten-second countdown and header.

## 2026-12-08 · Reader cache policy release (`618c7af`)

### Configure reader cache retention in JSON

Operators can edit [the reader cache policy](shared/cache-policy/reader-cache-policy.json) to assign content to LRU, static or daily retention and adjust cache limits, browser revalidation, warmup and offline shell assets. The shipped policy preserves the current assignments, including LRU for random homepage hadith cards and a daily pin for Sunnah of the Day and its linked page. Rebuild and restart the API and reader together after editing the file. Changing an assignment or the pinned translation clears server-side pins once and refills them on demand.

Verified against the same isolated SQLite store across two starts. A book outline survived forced expiry under the shipped policy. Changing only the JSON moved the outline to LRU, removed its old pin, applied a two-hour lifetime and rebuilt the expired response.

### Keep public reader reference data in a static cache

The server fills static entries on first use. They survive the ordinary 72-hour expiry and sit outside the 8 GiB LRU budget. Static retention covers book listings and metadata, book contents and outlines, Mushaf pages, individual ayahs in the default Khattab translation, Quran navigation and division metadata, and the Quran landing page. The Hadith homepage reuses static shelves, loads current articles, and draws its random reminder per visit. Individual random reminder cards use the LRU cache, which now records recent reads in batches.

Sunnah of the Day and its linked hadith page receive static retention for the current selection. A new selection releases the previous page, and choosing another reminder manually leaves the shared selection in place. Source edits, structural updates, canonical TOC imports and explicit flushes refresh affected content. A new version of a static response replaces the prior version in its slot.

The browser keeps visited static data in IndexedDB outside the 5,000-entry ordinary page limit and checks for updates with ETags. During idle time it stores the Quran navigation drawer, Surah, Juz and Manzil metadata, library shelves and all six book catalogs. Visited book and reading pages also retain their public data after server rendering. The existing service worker keeps the versioned header, footer, hamburger menu, fonts and icons in the browser. Account and reading controls continue to use the active session.

Verified locally with forced expiry, LRU pressure, source invalidation, version replacement, Sunnah rotation and a late fill for a previous selection. Three homepage visits produced different random cards. Repeat anonymous requests hit the HTML cache for the Quran landing page, Mushaf, book listings and the daily hadith. Chrome retained Quran metadata and the drawer under pressure from 5,001 ordinary entries and reopened a visited catalog offline with its header, footer and working hamburger menu. The production build populated all six catalogs in browser storage. All 57 server and Quran review tests, six targeted browser tests, both TypeScript checks and both production builds passed.

### Reuse public reader HTML for more collection and hadith links

Anonymous visits to letter-suffixed hadith references, the book catalog, Riyad, and Ahmad now reuse rendered HTML. For other collection roots, the reader learns the exact alias when the public pages API identifies a Hadith or Sirah book. The next eligible visit fills its HTML cache.

Verified locally that repeated visits to Muslim 8a, Riyad, Ahmad and the book catalog returned HTML cache hits. Nawawi 40 and Adab each progressed from discovery to a cache fill and a hit. Settings, account redirects, search links, and requests carrying cookies or authorization bypassed the HTML cache.

### Revalidate cached reader JSON without opening the response body

The reader API stores the ETag alongside complete cached page, outline, catalog and supported Quran responses. When a client sends a matching validator for a current entry, the API returns HTTP 304 using metadata alone. Older warm entries acquire their validator on first use. Scoped edits, generation changes and expiry still govern reuse. Operators can identify the fast path through `Server-Timing: reader-validated`.

Verified Bukhari 1 through the local API and reader proxy. Its 1,530,231-byte JSON response revalidated with an empty 304. Also checked a Hadith outline, the catalog and both single-page Mushaf API addresses. The regression test covers pre-upgrade entries, weak validators, editor-fresh reads, edits, generation changes and expiry. All 55 server and Quran review tests passed, along with the server and client TypeScript checks.

## 2026-12-08 · Stable reader release (`6619823`, tag `stable-2026-12-08`)

### Auto ads on Hadith Unlocked

Hadith Unlocked now relies on Google Auto ads. The reader no longer requests a separate ad below the content on Hadith Unlocked pages.

Verified in local Chrome with a stub publisher script. The homepage and Bukhari 1 each loaded the publisher script once and queued zero manual ad requests after scrolling to the footer. Quran 1:1 retained its existing manual slot. The reader TypeScript check passed.

### Shared hadith links load Similar Hadiths on expansion

Similar Hadiths uses the same full-width bilingual disclosure as Hadith details on the home page. Selecting the row or pressing Enter expands it in place. Opening a report from a link with an encoded colon or an existing similarity parameter now keeps Similar Hadiths collapsed. The reader skips the unused related-reference SQL query while loading the primary report. The complete-record API continues to include related cards. When the reader receives those cards inline from an older API or cache, it also starts collapsed and uses the same expand/collapse control.

Verified in Chrome on Ahmad 14484. The initial HTML contained zero similar cards. Expanding fetched 13 cards in one request, collapsing hid them, and reopening reused them. Browser tests covered server rendering with JavaScript disabled, retry after failure, and the homepage Hadith details disclosure. On the local Bukhari 1 page, Chrome verified zero cards initially, 31 after one request, zero on collapse, and 31 on reopening. On Bukhari 1, the reader now keeps the report visible and the Similar Hadiths heading in place while results load. Browser tests at 390 px and 1280 px checked the heading position during a delayed request, after the cards appeared, and after collapse. A separate test supplied the complete inline response and verified both toggles without a further request.

### Tafsir and History/Sirah passages use the bilingual reader

Tafsir items and their share text use Arabic and English, including when another translation is stored. History/Sirah keeps its existing Arabic and English columns. Local tafsir pages, source previews and lookup results, and History/Sirah permalinks, chapter pages and references can now load from Meilisearch. A missing or invalidated document rebuilds from the source. Remote tafsir continues to use its provider.

On a local comparison with matching responses, Ibn Kathir 1:1 fell from nine MySQL queries to zero, History 734 from 16 to zero, and History chapter 1 section 1 from nine to one. Targeted invalidation rebuilt all three. Checked bilingual display, navigation and print in Chrome.

### Hadith share image footer

The share image omits the English and Arabic canonical topic breadcrumbs. The footer retains the hadith grade and original chapter and book reference. Verified on Bukhari 1 in Chrome at 390px and 1440px. The reader TypeScript check passed.

### Bookshelf navigation from the main menu

Selecting Hadith in the main menu closes the drawer without opening the Google sign-in dialog over the bookshelf. Route changes now activate only the open drawer’s close button.

Verified in Chrome at 390px and 1440px. Both tests switched shelves, used keyboard navigation, searched across shelves and restored the selected book and search through browser history. They also checked every link on the Other shelf against the current library response, which contains 18 books in the local corpus. The AdSense preview regression and reader TypeScript check passed.

### Hadith lookups across the reader and homepage

The library homepage selects a fresh random report from an indexed eligibility list. It retrieves just the selected bilingual card. On a miss it can sample IDs through MySQL and rebuild the list in the background. Operators can prebuild the list and its cards with `npm run index:hadith-reader -- --homepage`, which is also included in `--all`. Per-book reminders and Sunnah of the Day retain their own selection rules.

Hadith chapter and canonical-topic pages, public web and MCP search results, MCP exact references, the report picker, Notebook references, bookmarks, and Community source previews now check Meilisearch for report data. Batch lookups reuse individual public records across different selections and fetch missing IDs together. Admin edits invalidate older snapshots. Account and feed membership continue to use their own visibility checks.

Locally, 24 distinct indexed homepage selections from 10,479 eligible IDs returned matching cards in 2–11 ms with zero MySQL queries. Six selections on the previous implementation took 344–1,864 ms. A Bukhari chapter fell from 13 queries to one, a canonical topic from five to one, and an MCP exact reference from 20 to zero. Physical and virtual search results also matched the SQL reader, with zero MySQL queries on the warm web search, MCP search and picker checks. Mixed bookmarks use bounded ID lookups on a cold read. Tests covered partial batch misses, order, admin edits and activity invalidation.

### Hadith cards and sharing show Arabic and English

Hadith items retain the existing two-column reader. Opening a card or its share image no longer requests additional translation languages. Verified in Chrome with a saved French preference, bilingual clipboard output, mobile and desktop reader checks, and visual inspection of Bukhari 1 and its share image.

### AdSense preview of hadithunlocked.com

The reader preserves the server-rendered page when AdSense displays it as an embedded HTML copy. Previously the client router tried to build a URL from the preview document’s missing origin and replaced the library with “Error | Uncaught Client Exception.”

Reproduced the error in Google’s signed-in mobile preview and traced the invalid URL to the live reader bundle using a Chrome srcdoc frame. A local browser regression test verifies the library heading and publisher script survive loading in that frame. The reader TypeScript check passed.

### Standalone Sharḥ passages use the reader index

Numbered commentaries and heading explanations can now serve their formatted text, source headings, navigation and alternative works from Meilisearch. A missing passage loads from MySQL and can populate the index in the background. All pagination windows share the same passage document. The fallback also loads publication details alongside the book, saving one query.

In local checks, Fatḥ al-Bārī on Bukhari 1 and Mukhtar heading 3271 each went from five MySQL queries to zero on an indexed read with warm navigation. Full responses and pagination windows matched the previous reader. Invalidating the Fatḥ al-Bārī text rejected its standalone document and the Bukhari detail containing that explanation, while the unrelated heading stayed indexed. All 19 commentary browsing and switcher browser tests passed.

### Concurrent hadith reader misses share one database load

When several requests reach the same API process for the same missing hadith detail or similar-card list, they share the database work. A request arriving after an admin edit starts a new read. The complete-record API also resolves the parent while rebuilding its similar cards so a concurrent change to the parent cannot populate the index using an earlier relationship.

Verified with 24 simultaneous requests for Ahmad 14484 on an empty reader index. All returned the same 13 cards and together issued seven MySQL queries, equal to one cold request. The next indexed request used zero. The server build and all 52 tests passed, including a concurrent edit and recovery from a failed database read.

## 2026-12-07 · Stable reader release (`1123e67`, tag `stable-2026-12-07-3`)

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
