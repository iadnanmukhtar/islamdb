# Book contents and source selection

The commentary title and its Arabic name lead the page. Book details opens the existing bilingual metadata panel. The primary reading link names the selected hadith collection. Works covering several collections expose a row of source choices, with the current choice marked. Both the read link and the outline update when the reader changes source.

The table displays starting references and chapter, section or subsection numbers. A chapter with linked sections has a disclosure. Links open the heading commentary or numbered explanation associated with that row. The desktop rail repeats chapter destinations and the active chapter. The search input retained its measured size through matches and an empty result at both widths.

The navy English heading, white-on-navy primary action, blue secondary links and selected source follow the Hadith contents. The Book details and Read actions measured 44 px high. The Arabic title matched Bukhari’s Kitab face at 24.75 px on phone and 28.386 px on desktop. A filter in the phone contents area and the desktop rail serves the same outline. The owner’s design decision for this Sharḥ placement is pending.

| State | 390 px | 1440 px |
| --- | --- | --- |
| Mukhtar, details open, Riyad source | [Phone](../evidence/390-details.webp) | [Desktop](../evidence/1440-details.webp) |
| Live reference | [Phone](../evidence/reference-390-details.webp) | |

## Shared contents rows

UX QA accepted the shared contents row on `client-8e4dWE7w.js` with `client-plotB4Md.css`. In Chrome at 390px and 1440px, Bukhari and Fatḥ al-Bārī used the same four-column ordering, starting-reference cell, disclosure, link colors, text hierarchy and cell padding for the expanded first chapter. The English chapter and section titles measured 15px and 13px. The Arabic titles measured 21.67px and 16.67px on phone, and 23.4px and 18px on desktop. Long Sharḥ titles wrapped across lines. The first section opened Bukhari §1.1 in the book and Fatḥ al-Bārī on Bukhari 1 in the commentary. Back restored the expanded commentary outline and Forward reopened the same passage.

| Expanded first chapter | 390px | 1440px |
| --- | --- | --- |
| Bukhari contents | [Phone](../evidence/toc-book-390.webp) | [Desktop](../evidence/toc-book-1440.webp) |
| Fatḥ al-Bārī contents | [Phone](../evidence/toc-sharh-390.webp) | [Desktop](../evidence/toc-sharh-1440.webp) |

On phone, both first chapters measured 39px for the starting reference and 67px for the outline number. Ahmad’s C5.10 fit on one line without a disclosure or horizontal scrolling. Bukhari S65.1.1 matched the commentary subsection’s title font, color and indentation at both widths. Filtering Mukhtar’s Adab outline for “repaying” showed its parent and a single matching row, which linked to Adab 12.

The rebuilt component retained all 4,048 live row identities, bilingual titles, numbers, starting references and destinations in the four recorded source outlines. The owner’s decision on the revised placement is pending.
