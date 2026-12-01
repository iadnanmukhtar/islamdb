# Hadith and history book reader

Use the [shared book headings and navigation rails](../../shared/book-headings.md) for this placement.

UX QA accepted the following components on local build `C2NNsXgV`. Owner design decisions are pending.

Choose a work using the [catalog language badge](../../shared/catalog-language-badge.md) and its [book contents](../hadith-book-contents/README.md). Chapter headings, section navigation and the reading dock orient the reader within the work. On desktop the chapter rail keeps its active entry visible. The [Headings control](components/heading-navigation.md) follows the reading position at both widths. Open it to browse the bilingual outline or print.

| Component | UX review case |
| --- | --- |
| [Section reader](components/section-reader.md) | Open Bukhari §1.1 and Ibn Hisham §1.1 to review the shared toolbar, chapter and section headings, reading columns, passage footers and navigation. |
| [Passage permalink](components/passage-permalink.md) | Islamic History 632 and 633 land at the cited passage on opposite sides of a section boundary. Ibn Hisham 10 has visible neighbors within the same section. |
| [Shared passage card](../../shared/hadith-card.md) | Bukhari 1, Islamic History 633 and YQ Sirah 1 use the same passage hierarchy, with source-specific links and language availability. |
| [Print dialog](components/book-print.md) | Open Print book in Ibn Hisham chapter 10, then inspect the current chapter and range selectors. |

UX exercised 24 local contents, chapter and numbered entry cases in Chrome at 390px and 1440px. All fit the viewport. Reference links, language switches, keyboard focus, guest sign-in and dismissal, sharing, Back and Forward worked in the corresponding contexts. The live Bukhari, Ibn Hisham and Islamic History records supplied observational context. The owner's shared reading requirement determined the History and Sirah treatment. Signed-in behavior has separate [functional fixture coverage](../../../screens/features/hadith-history-reader/README.md).

UX QA accepted the [source footnotes and virtual-book notes](components/source-notes.md), [Arabic quotations and translations](components/historical-quotations.md), and [numbered footnotes and previews](components/historical-footnotes.md) on build `BWPc2mv9`. Each review includes the live comparison, phone and desktop evidence, and the local records used.

[Passage video previews](components/video-previews.md) place each linked episode beside its title above the footnotes. The card supports thumbnail and play-tile variants, keyboard activation and timestamped source links.

A numbered hadith can open its [Share chooser and image preview](../../shared/share-dialog.md). History passages use the same chooser with their passage title and five primary actions.
