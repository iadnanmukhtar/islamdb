# Reading a book section

Open [Bukhari §1.1](http://127.0.0.1:3006/bukhari/1/1) or [Ibn Hisham §1.1](http://127.0.0.1:3006/ibnhisham/1/1) from the book contents or by its URL. The reference for the shared interaction is the [production Bukhari section](https://hadithunlocked.com/bukhari/1/1). The historical work retains its own titles, introductions, language availability, citations and ordered passages. Its numbered citations open in the [chapter stream](passage-permalink.md).

| Region or action | Expected result |
| --- | --- |
| [Headings picker](headings-subnav.md) | The ordered section rows identify starting references, section numbers, source titles and counts. Follow a row to read that section. The active row identifies the reader’s position. |
| Chapter title and breadcrumbs | English and Arabic book, chapter and section references locate the current segment. Links point to the relevant collection or heading. Hover titles provide the full source names. |
| Chapter and section introductions | A supplied introduction appears on the heading's first page. Heading bookmark and private note belong to that heading. Social actions and the reflection disclosure attached to the introduction belong to its content item. |
| Heading explanations | A heading with attached Sharḥ shows the available languages, expandable text and a full-screen link to the source explanation. [Bukhari §10.54](http://127.0.0.1:3006/bukhari/10/54) links to Ibn Hajar’s explanation 3272. |
| Reading languages | One selection applies to the introductions, item headlines and passage columns throughout the section stream, including newly loaded neighbors. A single remaining language stays selected. An English-only passage remains readable with Arabic selected elsewhere. |
| Report or historical passage | Each supplied title, narration, note, footnote and citation remains attached to its numbered item. An Arabic and English record has both columns by default. |
| Hadith metadata | Render available classification, grade with its grader, and source-ordered collection links. Bukhari 1 lists Riyad, Ibn Rajab, Nawawi and Adhkar. Each opens the corresponding book. |
| Record actions | Bookmark, note and like apply to the displayed source item. Reflection links carry the exact numbered reference and comments fragment. Share includes the displayed title and citation, with image, post, copy, print and other sharing choices. The English info links on a Hadith card open the numbered detail page. |
| Section navigation | The desktop rail exposes section links and neighboring chapters. The dock and scrolling continue through adjacent sections without repeating the boundary record. The reading URL tracks navigation. Browse Back and Forward to return to the selected source. |
| Print | Print the active page or a selected chapter or section range, preserving source references, titles and reading order. [Book print](book-print.md) |

## Functional acceptance

Functional QA accepted `DWf-5FaM` at 390px and 1440px. The source titles and both passage bodies for Bukhari 1 and Ibn Hisham 1 matched the live records, including the Arabic diacritics. The complete bilingual section menus matched on all six Bukhari rows and 96 Ibn Hisham rows, including starting references, counts and destinations. Both reading trails retained the book, chapter and section links with their source tooltips.

Four [focused browser regressions](../../../../../client/tests/section-reader-parity.spec.ts) passed. The section-language choice reached newly appended records and persisted across books and reload. YQ Sirah remained readable with a saved Arabic-only preference. Bukhari 1's collection references matched the supplied order and opened each book. Both sections’ Share dialogs cited the displayed record, and guest bookmark, note, like and reflection controls showed dismissible sign-in feedback.

Signed-in checks used local fixture responses. Each note and like used its own source ID (95542 for Bukhari, 586562 for Ibn Hisham). The reflection link reached the numbered citation and comments fragment. On the historical passage it opened the intended editor both on in-app navigation and after reloading the URL. Chapter and section introduction sharing used the corresponding introduction anchor. Bukhari heading explanation 3272 opened its full-screen reader and returned to the section.

A separate regression audit checked all 604 main-detail links on Bukhari 1, Bukhari 41, Ahmad 2331 and Ibn Rajab 11 against the original numbered Hadith reader.

Functional QA accepted the desktop rail correction on build `sVEfqZMr`. On Bukhari and Ibn Hisham at 1440px, exactly one rail row matched the current section on direct entry, selecting section 2, Back, Forward, and scrolling into and out of the adjacent section. The contextual chapter heading at the top of section 1 preserved its selection. The focused Back regression and two adjacent section-loading regressions passed.
