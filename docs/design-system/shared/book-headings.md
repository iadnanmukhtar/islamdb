# Book headings and navigation rails

The owner selected the Hadith book reader as the common design for chapters and sections across book browsing experiences, and the same heading-rail approach wherever readers browse a book outline. Use the Bukhari section and Ibn Hisham section readers as the visual references. Each route supplies its own book, headings, current selection and destinations. [Bukhari §1.1](http://127.0.0.1:3006/bukhari/1/1) · [Ibn Hisham §1.1](http://127.0.0.1:3006/ibnhisham/1/1)

## Chapter and section context

A chapter has a prominent English title on the left, an Arabic Kitab title on the right, and its bookmark and note actions grouped with the heading. The breadcrumb follows the chapter. A section opens on a light gray panel with a fine top border, a blue title, its section number and its available actions. Preserve the source’s Arabic numerals, separators, diacritics and numbering precision. At phone widths the two titles stack in reading order. A commentary can return to its own source-selected outline from the breadcrumbs while the heading titles link to the source book.

For a reuse check, inspect the title elements, not just the enclosing panel. In the reviewed 390px Bukhari and Ibn Hisham readers, the English and Arabic chapter titles measured 20px and 29.17px. Section titles measured 15px and 25px, with the Arabic numeral and text retaining their relative emphasis. The section foreground was `#2c9be5`, the panel `#f8f8f8` and the breadcrumb links `#185d96`. Reader text-size settings can change these measurements. [Section reader](../features/hadith-history-reader/components/section-reader.md)

## Contents table rows

Hadith, History/Sirah and Sharḥ use the same table row for chapters, sections and nested subsections. Keep the starting reference in its own small, single-line cell, followed by the outline number, English title and RTL Arabic title. The chapter disclosure sits beside its number when there are sections to open. Section rows use smaller, regular-weight titles. Keep the full source title on Sharḥ, its stable outline target and the link to the associated explanation. A source-book row retains its section reading destination and language selection. [Shared contents row](../../../client/src/features/reader/book-outline-row.tsx) · [Expanded table comparison](../features/sharh-browsing/components/contents.md#shared-contents-rows)

## Desktop rail and phone navigation

Place the scrollable vertical outline alongside the reading column. Keep the book identity, current chapter, previous or next chapter links when available, and ordered headings legible as distinct levels. Each heading occupies its own row. Retain subsection indentation, fallback labels, RTL titles, published counts where the placement exposes them, and the route’s existing link destinations. Highlight the current location and keep it visible by scrolling the rail independently. Flat books use the book title and their own flat outline.

On phones, preserve the reading column and keep the same destinations reachable through the placement’s existing outline, Headings or Sections control. Verify the active row when the desktop rail scrolls out of its initial position and when a keyboard user opens the mobile control. [Headings navigation](../features/hadith-history-reader/components/heading-navigation.md)

| Placement | Data and behavior to preserve |
| --- | --- |
| Hadith and History/Sirah section reader | Source chapters, sections, nested subsections, available adjacent chapters, bilingual Headings menu, and active position as more passages load. |
| Sharḥ passage | The rail identifies the work being explained. Its rows open the source book, while commentary breadcrumbs return to the source-selected Sharḥ contents. Passage arrows follow the commentary sequence. |
| Hadith, History/Sirah and Sharḥ contents | Keep the heading filter, in-page active chapter, authored introductions where supplied, and chapter destinations. A Sharḥ chapter opens its linked full explanation. |
| Authored introduction | Keep links to individual introduction articles and the first reading destination when available. |
| Numbered Hadith detail | Retain the source context and report-specific panel destinations. Keep counts in the desktop rail and plain labels in its approved Sections menu. [Sections menu](../features/hadith-source-detail/components/sections-menu.md) |
| Quran contents and reading | Preserve the selected edition, Surah/Juz/Manzil outline and bilingual labels where available. Reading headings retain their passage targets. The separate Quran Navigate drawer remains available. |

The shared approach is an owner decision. Each new placement still receives a route-specific review and an owner decision on its implementation.

## Implementation

Use the shared heading renderer and breadcrumbs for book chapter and section context. Use the heading-rail component for the desktop list and active-row visibility. The source-heading rail supplies the common book-reader header, adjacent chapters, and nested rows. Keep selection state and destination generation with the route that knows the record. [Chapter and section headings](../../../client/src/features/reader/book-headings.tsx) · [Shared rail](../../../client/src/features/reader/book-heading-rail.tsx) · [Source-heading rail](../../../client/src/features/reader/source-heading-rail.tsx) · [Responsive headings menu](../../../client/src/features/reader/book-heading-menu.tsx)

## Browser coverage

At 390px and 1440px, Chrome compared the Bukhari and Ibn Hisham section readers against Fatḥ al-Bārī on Bukhari 1. The computed heading fonts, sizes, line heights, foregrounds and panel colors matched across all three. At 1440px, the direct-entry Bukhari and Ibn Hisham readers showed a vertical desktop list. Opening Ibn Hisham §1.96 brought the selected row of a 109-row menu into view at both widths. Escape closed the menu and returned keyboard focus to its trigger. [Bukhari §1.1](http://127.0.0.1:3006/bukhari/1/1) · [Ibn Hisham §1.96](http://127.0.0.1:3006/ibnhisham/1/96)

The desktop inventory covered Hadith book contents, an authored introduction, numbered Hadith detail, Hadith and Sirah section readers, Sharḥ contents, heading and numbered explanations, Quran contents and the Quran translation reader. Every inspected heading occupied its own row. The corresponding desktop rails were hidden on phones. Bukhari 1’s Sharḥ rail included the source book, six section destinations and the adjacent source chapter. The first passage’s separate next control led to Fatḥ al-Bārī on Bukhari 2.
