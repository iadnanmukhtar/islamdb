# Hadith and history book contents

Readers enter a collection from the hadith home shelf, from [Books → Hadith](http://127.0.0.1:3006/books?hadith) or [Books → History & Sirah](http://127.0.0.1:3006/books?history), or directly at its book alias. Open [Sahih al-Bukhari](http://127.0.0.1:3006/bukhari) for a bilingual hadith work, [Islamic History](http://127.0.0.1:3006/history) for a bilingual history work, or [Yasir Qadhi’s Seerah](http://127.0.0.1:3006/yqsirah) for an English-only outline.

1. Identify the work in the [book heading](components/book-heading.md). Open [Book details](components/details-disclosure.md) for its [bibliographic metadata and description](components/book-metadata.md), or choose Start reading to open the first readable chapter or section.
2. Browse the [chapter table](components/chapter-outline.md), expand a chapter, or use the [heading filter and desktop contents index](components/heading-filter.md). Where both languages are available, choose the chapter title columns independently of the reminder. [Language column controls](../../shared/language-columns.md)
3. Follow a heading into the reader. Back returns to this book with its filter, chapter expansion, details disclosure, chosen title language and scroll position. Forward opens the selected reader again.
4. At the end of the table, the [book reminder](components/book-reminder.md) offers a numbered report or passage from this work.

## Functional QA evidence

Functional QA accepted the reopened contents components at 390px and 1440px on 2026-11-28. The final local assets were `reader-B4z6hYkM.js` and `reader-BXniht_n.css`. The final disclosure regression pass exercised both families’ Back paths, keyboard activation and delayed hydration. Previous passes covered all 7,720 heading identities and destinations across Bukhari, Adab, Islamic History, Ibn Hisham and YQ Sirah. The public contents workflow runs as a guest. Random reminder replay, partial metadata and missing translations in a mixed outline used controlled local responses.

| Entry and state | Expected and verified outcome |
| --- | --- |
| Bukhari, fresh direct load with JavaScript requests held | First Space opened the native disclosure, hydration preserved it, Enter closed it, and Start reading retained its independent destination. |
| Bukhari or Islamic History, selected nested heading | The section opened under the correct collection and returning restored the selected contents state. |
| YQ Sirah, English-only chapter titles | All 54 chapter rows remained readable without a language switch. |
| Islamic History, bilingual topic fixture | Hiding a chapter title language left the reminder bilingual. Switching reminder columns left the outline selection intact. |
| Bukhari and YQ Sirah, match → no match → clear | Visible input and wrapper retained their dimensions and focus while typing. Clearing restored the original expansion. |

[Focused browser tests](../../../../client/tests/book-browsing.spec.ts) · [Hadith and history contents implementation](../../../../client/src/features/hadith/hadith-contents.tsx)

Functional QA accepted the cross-family contents update on local build `C2NNsXgV`. Against the local source rows, all 7,720 ordered headings across Bukhari, Adab, Islamic History, Ibn Hisham and YQ Sirah retained their identifiers, titles, starting references and expected destinations. Browse to Ibn Hisham chapter 10 for a chapter-owned opening, or choose Islamic History chapter 1 for a first-section entry. Both expose the same chapter table and reminder workflow. [Reader navigation checks](../hadith-history-reader/README.md)

At 390px and 1440px, controlled requests supplied failure, empty and same-record populated reminders for Bukhari 1, Islamic History 1 and YQ Sirah 1. Retry and refresh recovered in place. Bookmark, note, like and reflection actions showed dismissible guest feedback. Share offered the displayed citation. Source links opened numbered Hadith detail or the numbered historical passage within its chapter.

[Shared Soft Outline icons and action states](../../shared/soft-outline-icons.md)
