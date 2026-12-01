# Hadith card

The card identifies the displayed report, renders its source text and available metadata, and provides record-specific actions. Standalone cards keep their own language selection. Section cards follow the chapter reader’s saved language selection. The English detail link in an excerpt opens the displayed numbered report, including a virtual reference. The numbered Hadith detail page omits its own detail link. History and Sirah cards link their numbered references directly to the passage in the chapter reader.

The shared component appears on the hadith home reminder, in [book contents reminders](../features/hadith-book-contents/components/book-reminder.md), in [chapter readers](../features/hadith-history-reader/README.md), on numbered detail pages and in related reports. The book contents placement uses a compact report with links to its source, chapter and section. The homepage reminder has its own expandable details and reflection composer.

Functional QA replayed Bukhari 412 in the book contents context at 390px and 1440px. Its source and info links opened `/bukhari:412`, with context links to `/bukhari/8/35` and `/bukhari/8`. Independent card and outline language checks used guest browsing. Existing signed-in action regressions use local fixtures.

[Card implementation](../../../client/src/features/hadith/hadith-card.tsx) · [Language column controls](language-columns.md) · [Homepage tests](../../../client/tests/hadith-home.spec.ts) · [Reader tests](../../../client/tests/study.spec.ts)

On build `C2NNsXgV`, Functional QA verified a bilingual History passage and an English-only YQ Sirah passage. A Sirah passage preserves its own citation inside the chapter reader. The signed-in bookmark fixture for History 1 persisted after reload and stayed separate from History 2.

Numbered Hadith detail retains both language columns and language controls, including on [Ahmad 2331](http://127.0.0.1:3006/ahmad:2331), whose text fields are empty. The action bar belongs to the English column. Hiding English hides that bar and keeps Arabic visible. Restoring English restores the controls. The numbered report remains available for both languages and links to its own collection and heading.

Functional QA compared the restored detail with the pre-parity local reader at 390px and 1440px on Bukhari 1, Ahmad 2331 and Ibn Rajab 11. Source references, column visibility, action order, section-menu destinations, desktop rail entries and available evidence panels matched in bilingual and Arabic-only states. Share opened the report's choices and exported its bilingual image. The grader styling regression and the virtual report’s signed-in source-note fixture also passed. The reviewed candidate was `ksrdKfxD`.

After the final API correction, the 604 main-detail links in Bukhari 1, Bukhari 41, Ahmad 2331 and Ibn Rajab 11 matched the baseline in order, accessible label, text and destination. Bukhari 1 had 20 links within Also found in. Following its Ibn Rajab section link reached `/ibnrajab50/1/1#11`, and Back returned to Bukhari 1 at both widths. On the same API, the Bukhari and Ibn Hisham section entry paths again passed Back and Forward checks.

The [Share dialog](share-dialog.md) uses the record displayed by the card, including on the homepage reminder.
