# Hadith and history book reader

Enter from the [book contents](../hadith-book-contents/README.md), from a numbered reference on a reminder, or by opening a passage URL. The [section reader](components/section-reader.md) uses its chapter heading, breadcrumbs, outline and navigation dock to locate the reader within the work. The [shared passage card](../../shared/hadith-card.md) keeps text, references, notes, controls and actions attached to each record.

- In a chapter, scroll to continue in either direction or use the dock to change pages. Long sections retain their page size and reading order.
- History and Sirah can place records directly under chapters as well as sections. [Ibn Hisham chapter 10](http://127.0.0.1:3006/ibnhisham/10) starts at 275 before section 1 begins at 276. Islamic History places 767 between numbered sections 17 and 18 of chapter 2.
- Open a Hadith info link to inspect its source evidence. Open a History or Sirah [passage permalink](components/passage-permalink.md) to read the cited item among its neighbors.
- Read [source notes, virtual notes and historical quotations](components/source-notes-and-quotations.md) in their passage context.
- In YQ Sirah, open an episode from its source citation or the [video previews](components/video-previews.md) following the passage.
- The [print dialog](components/book-print.md) can print the current page or a selected range in reading order.

[Browser regression cases](../../../../client/tests/book-reader-parity.spec.ts) · [Section and pagination cases](../../../../client/tests/study.spec.ts)

## Functional QA decision

Functional QA accepted local build `C2NNsXgV` at 390px and 1440px. The reference for the numbered History and Sirah interaction is the owner's decision to open the chapter stream. Live and earlier local numbered Hadith and Sirah templates were also opened in Chrome at both widths to verify record identities.

| Starting route or condition | Action and verified result |
| --- | --- |
| `/history/2/1?o=50` | Opened the source reference for 475. Its colon URL stayed visible, the source title matched, and cards 474 and 476 remained in the stream. Back, Forward and reload returned to the selected record. |
| History 515, 734 and 768 | Each colon URL located its record within the second page or the applicable chapter-owned group. History 6993, Ibn Hisham 1666 and YQ Sirah 1033 also entered at the last record of each work. |
| `/history/2/17` | Scrolling past 766 appended 767–768 from chapter 2, followed by section 18 beginning with 769. Two left-arrow turns reversed the transitions. |
| `/books?history` | Catalog labels distinguished English-only YQ Sirah from bilingual Islamic History and Ibn Hisham. Searching for Ibn Hisham, opening the book and selecting chapter 10 reached passage 275 before section 1. |
| `/yqsirah:1` | The single English column kept its title and footnotes. The footnote's fragment resolved on fresh entry. The comments fragment reached the reflection control. |
| `/bukhari/1/1` | Both Hadith info actions retained the Bukhari numbered detail destination. |
| Signed-in History 1 fixture | The bookmark used source ID 609139 and URL `/history:1`. Reload kept it saved, and History 2 remained unselected. |

The seven focused browser tests passed. Account writes used local fixture responses. Print checks inspected the prepared print document with the native print dialog stubbed.

A separate source-order check compared the reader’s section and chapter-owned passage groups against every passage ordered by ordinal and ID. It matched 1,666 passages across 97 Ibn Hisham chapters, 6,993 across five Islamic History chapters and 1,033 across 54 YQ Sirah chapters. Following all 99 API pages of Islamic History chapter 2 also returned each passage from 416 through 1796 exactly once.

The numbered Hadith detail restoration was separately verified on build `ksrdKfxD`. Bukhari and Ibn Hisham chapter cards retain their distinct source destinations. Following either reference and returning through browser history restores the chapter. [Restored Hadith detail behavior](../../shared/hadith-card.md)

[Shared Soft Outline icons and action states](../../shared/soft-outline-icons.md)

The [shared Share dialog](../../shared/share-dialog.md) opens from each passage. Numbered Hadith supports image export. Historical passages keep their own source link and five primary actions.
