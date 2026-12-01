# Sections menu

The owner approved the sticky Sections menu for numbered Hadith detail on November 28, 2026. The numbered Hadith reader reuses the [book reader’s Headings menu](../../hadith-history-reader/components/heading-navigation.md). The muted Sections label sits at the left of a full-width white row. The current section and Soft Outline chevron sit at the right. The entire 44 px row opens the menu, and the blue focus ring encloses the row during keyboard use.

The retained source book and heading links come first. The report’s own sections follow, using plain labels. The blue leading rule and gray fill mark the current row. At the owner's request, the menu omits numerical counts and the desktop rail shows them beside their sections. Long heading links wrap within the panel. A sparse record offers only the sections present on its own page.

| View | Phone, 390 px | Desktop, 1440 px |
| --- | --- | --- |
| Book reader reference | [Headings closed](../evidence/390-headings-closed.webp) · [Open](../evidence/390-headings-open.webp) | [Headings closed](../evidence/1440-headings-closed.webp) · [Open](../evidence/1440-headings-open.webp) |
| Bukhari 1 | [Sections closed](../evidence/390-sections-closed.webp) · [Open](../evidence/390-sections-open.webp) | [Sections closed](../evidence/1440-sections-closed.webp) · [Open](../evidence/1440-sections-open.webp) |
| Bukhari 1 at Explanations | [Selected row](../evidence/390-sections-active.webp) | [Selected row](../evidence/1440-sections-active.webp) |

UX QA accepted reader bundle `reader-wXt8yrIa.js` and stylesheet `client-C5PYTVRl.css`. The finished Sections trigger matched Headings in measured height, horizontal padding, colors, current-title weight, chevron and placement. Both menus opened with Enter and returned focus to the trigger on Escape. Selecting Explanations closed the panel and updated the sticky title. Reopening it during the scroll kept Explanations selected across 42 animation frames in each of two runs at each width.

Bukhari 1 exposed Chain of Narrators; Bukhari 41 omitted it and exposed Definitions. The section labels on both records had no counts. Bukhari 1's desktop rail retained badges including 7 narrators, 7 explanations and 31 similar reports. Direct entry to Ahmad 2331 at Scholarly Grades also retained the correct active row when the menu opened. [Desktop rail](../evidence/1440-rail-counts.webp)
