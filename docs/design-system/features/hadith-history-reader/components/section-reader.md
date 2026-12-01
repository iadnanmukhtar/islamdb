# Shared section reader

Use the Bukhari section as the design reference for both book families. Keep the current chapter, section, introductory commentary and numbered text in that order. A numbered Hadith reference can open source detail. A historical passage reference identifies its position within the stream.

| Component | Treatment and review evidence |
| --- | --- |
| Section navigation | The [Headings row](heading-navigation.md) shows the active title and opens the bilingual outline and Print book. The desktop rail follows the reading position. |
| Headings and location | Use a black English chapter title and a larger right-to-left Kitab title. The underlined breadcrumbs follow the chapter. Section headings use #2c9be5 on a pale background. At 390px the English chapter and section type measure 20px and 15px. At 1440px they measure 27.36px and 15.3px. |
| Introductory text | Show the supplied text, its heading actions and its reflection disclosure. English-only commentary spans the available width. Keep the supplied titles and source wording for historical records. |
| Reading languages | The section's [language controls](../../../shared/language-columns.md) apply across its introductory text and passage cards. A newly appended section inherits the selected language. Keep a single-language passage visible when it is the only available text. |
| Numbered passages | Put English above Arabic on phones. At 390px the reading column starts at x25 and measures 340px. Desktop uses two 413px columns at 1440px. The English body is 15px with a 23.25px line height on phone and 23.7px on desktop. Arabic body type is 21.67px on phone and 23.4px on desktop. |
| Passage footer | Keep supplied classification, grade and parenthesized grader with the passage. The English collection links follow source order. Use the muted action row for bookmark, note, like, reflections, Hadith detail where applicable, and sharing. Share opens the chooser before image editing or printing. |
| Heading explanation | Give supplied scholarly commentary its own heading, readable source title and full-screen destination. Short commentary fits at natural height. The longer Bukhari §10.54 explanation expands in place, collapses again and links to the full source. |

UX compared both section routes at 390px and 1440px with the live Bukhari section, then exercised the reader controls using the keyboard and pointer. The four “also in” collection destinations in Bukhari 1 matched the live order. Its phone and desktop section table fit the same available widths as the reference, approximately 378px and 1413px. YQ Sirah supplied the English-only reading case. The local Ibn Hisham source omits the leading ✧ on its two introductions, which appears in the live source text.

[Book reading](../README.md) · [Functional verification and links](../../../../screens/features/hadith-history-reader/components/section-reader.md)


UX QA accepted build `sVEfqZMr`. Bukhari and Ibn Hisham each kept exactly one highlighted desktop rail link on direct entry, switching sections, Back and Forward. The highlight remained visible at both visited positions. The six responsive journeys across Bukhari, Ibn Hisham and YQ Sirah passed. Keyboard language switching, its persisted state, the disabled final language, sharing, print, returning from a reference and the expanded headings menu were exercised. Owner design approval is pending.

The images below record the earlier section-reader review. The current navigation screenshots accompany the [Headings design](heading-navigation.md).

| Reader and state | Phone | Desktop |
| --- | --- | --- |
| Bukhari §1.1 opening | [390px](../evidence/section-390-bukhari-settled.webp) | [1440px](../evidence/section-1440-bukhari-settled.webp) |
| Ibn Hisham §1.1 opening | [390px](../evidence/section-390-ibnhisham-settled.webp) | [1440px](../evidence/section-1440-ibnhisham-settled.webp) |
| Bukhari 1 passage footer | [390px](../evidence/section-390-bukhari-footer.webp) | [1440px](../evidence/section-1440-bukhari-footer.webp) |
| Ibn Hisham section picker | [390px](../evidence/section-390-ibnhisham-menu.webp) | [1440px](../evidence/section-1440-ibnhisham-menu.webp) |
