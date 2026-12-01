# Chapter table and nested headings

The Chapters section begins with the collection’s ordered chapter rows, preceded by authored introduction links when present. A chapter with child headings has a disclosure. Activating it adds section and subsection rows under that chapter. Activating it again collapses the group. Indentation distinguishes subsections from their parent sections. Each available title links to the destination supplied for that heading. Both families show the supplied starting reference. A chapter with its own opening passage opens at that passage. A chapter beginning in its first readable section links directly there.

The chapter column controls appear for a bilingual outline. A single-language title remains usable even when other rows show just the other language. Filtering and following a link preserve the selected language on Back. A pending expansion leaves the table in place. A failed section request offers an inline retry.

Functional QA compared all entries and destinations in five live outlines and followed representative links at both widths. Bukhari chapter 65 exercises three heading levels. Islamic History includes a nested link to `/history:9`. In Lu’lu’ wal-Marjan, the authored introduction opens `/lulu-marjan/introduction` and Start reading opens the readable chapter zero at `/lulu-marjan/0/1`.

Starting hadith numbers use 12px type and stay on one line, including ranges and letter suffixes. The column expands for the longest visible reference. Functional QA verified the following on local build `reader-CZXC1GsJ.js` at viewport widths of 390px and 1440px. Each reference fit inside its cell and the table stayed inside the viewport.

| Outline | Verified rows |
| --- | --- |
| Bukhari | Chapters 15–18 show `1005`, `1040`, `1067` and `1080`. Chapter 15 section 2 shows `1006`, and chapter 65 section 92 subsection 4 shows `4945b`. |
| Musannaf Abd al-Razzaq | Chapter 16 and an expanded section display five-digit references `10312` and `10322`. |
| Muslim and Ahmad | The live tables wrapped `3006-3014` and `24009-16`. On the local phone layout, the complete values occupied 69px of a 77.9px cell and 61px of a 70.2px cell respectively. |
| Islamic History | Chapter 1 expands to reveal `/history:9`. The chapter table includes the supplied starting passage number, as in Hadith. |

[Language column controls](../../../shared/language-columns.md) · [Heading filter](heading-filter.md) · [Hierarchy, chapter zero and retry tests](../../../../../client/tests/book-browsing.spec.ts)
