# Hadith and history book contents

Use the [shared book headings and navigation rails](../../shared/book-headings.md) for this placement.

**Proposed design. Owner approval is pending for each component below.**

From the book directory a reader opens a work, checks its bibliographic details, then follows a chapter or nested heading. Both book families use the same layout. On phones the heading filter sits below the bilingual book title. On desktop it heads the contents rail. The primary Start reading link opens the first readable destination.

| Component | Placement and review case |
| --- | --- |
| [Book details disclosure](components/book-details-disclosure.md) | Use Enter or Space on Book details beside Start reading. |
| [Book details panel](components/book-details-panel.md) | Open Bukhari for the bilingual metadata and count. Compare YQ Sirah for history metadata. |
| [Starting hadith numbers](components/starting-hadith-numbers.md) | Compare the first column for Bukhari chapters 15–18 and the adjacent chapter labels. |
| [Heading hierarchy](components/heading-hierarchy.md) | Expand Bukhari chapter 65 and compare its sections and subsections. Scroll to the reminder. |
| [Language controls](../../shared/language-columns.md) | Switch the outline and the reminder independently. Check the English-only YQ Sirah outline. |
| [Contents filter](../../shared/contents-filter.md) | Search for a heading, enter an unmatched term, clear the field and return from a result. |

UX compared production Bukhari with the local reader at 390px and 1440px. The approved Quran contents supplied the hierarchy and filter reference. The Hadith home reminder and numbered report supplied the language-control reference. The reviewed assets were `reader-B4z6hYkM.js` and `reader-BXniht_n.css`.

| Local record | Phone | Desktop |
| --- | --- | --- |
| Bukhari contents | [Closed disclosure](evidence/390-bukhari-closed.webp) | [Closed disclosure](evidence/1440-bukhari-closed.webp) |
| Bukhari metadata | [Open disclosure](evidence/390-bukhari-details.webp) | [Open disclosure](evidence/1440-bukhari-details.webp) |
| Production and local, details open | [Phone comparison](evidence/390-details-comparison.webp) | [Desktop comparison](evidence/1440-details-comparison.webp) |
| Bukhari filtered to S65.1.1 | [Subsection](evidence/390-bukhari-subheading.webp) | [Subsection](evidence/1440-bukhari-subheading.webp) |

[Local Bukhari contents](http://127.0.0.1:3006/bukhari) · [Local Ibn Hisham contents](http://127.0.0.1:3006/ibnhisham) · [Local YQ Sirah contents](http://127.0.0.1:3006/yqsirah)

## Shared Hadith and History browsing

UX accepted the shared contents on build `C2NNsXgV` at 390px and 1440px. Islamic History, Ibn Hisham, YQ Sirah and Bukhari show the starting number before the chapter code and open the bibliographic disclosure by keyboard. The visible filter kept its dimensions through matching, empty and cleared states. The book's actual count appears in its metadata, using passages or ahadith as appropriate. Each work supplies a numbered [book reminder](components/book-reminder.md). The [catalog language badge](../../shared/catalog-language-badge.md) describes each book on entry.

[Islamic History on phone](evidence/390-history-contents.webp) · [Islamic History on desktop](evidence/1440-history-contents.webp) · [Chapter reader](../hadith-history-reader/README.md)
