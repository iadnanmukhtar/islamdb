# Sections menu on numbered Hadith

The Sections bar offers the current report’s collection and context links, followed by the Hadith, Reflection and available evidence sections in reading order. The collapsed bar shows the active section. The menu uses the same disclosure and keyboard behavior as the book reader’s [Headings menu](../../hadith-history-reader/components/headings-subnav.md). A numbered report keeps its own section links. The menu shows labels without totals. The desktop rail continues to show the source totals.

Open the bar with Space or Enter. Escape closes it and returns focus to the trigger. Choosing a section closes the menu and moves to that section. Choosing a collection, chapter or section link opens its own route. Only sections with source data appear in the evidence list.

| Example | Menu entries | Local coverage |
| --- | --- | --- |
| [Bukhari 1](http://127.0.0.1:3006/bukhari:1) | 10 | Also found in, collection navigation, Back and Forward |
| [Bukhari 41](http://127.0.0.1:3006/bukhari:41) | 10 | Definitions is present, Chain of Narrators is absent |
| [Ahmad 2331](http://127.0.0.1:3006/ahmad:2331) | 5 | Collection, chapter, Hadith, Reflection and Scholarly Grades |
| [Ibn Rajab 11](http://127.0.0.1:3006/ibnrajab50:11) | 10 | Virtual report retains its own collection and heading links |
| [Ibn Majah 4166](http://127.0.0.1:3006/ibnmajah:4166) | 11 | All six evidence sections appear |

Functional QA accepted `reader-CclIzxFU.js` with `client-C5PYTVRl.css`. Chrome checked all 46 links against the previous destinations and source order at 390px and 1440px, including the removal of counts from the section labels. Keyboard open, selection, Escape with restored focus, and desktop rail counts passed. On Bukhari 1, following the collection link and using Back returned to the selected section. Forward reopened the collection.

Direct entry at [Ahmad 2331, Scholarly Grades](http://127.0.0.1:3006/ahmad:2331#grades) highlights Scholarly Grades, even on a short page where the heading cannot reach the sticky bar. Moving between the already visible Reflection and Scholarly Grades sections updates the label and highlight. Back and Forward restore each section. The [book Headings regressions](../../../../../client/tests/reader-headings.spec.ts) also passed for scrolling, nested sections, earlier and later pages, flat books, keyboard navigation and print-dialog return.

Functional QA accepted the follow-up `reader-wXt8yrIa.js`. On Bukhari 1, reopening Sections 550 ms after choosing Explanations kept Explanations selected while the page finished scrolling. A browser mutation observer recorded no intervening section label after Explanations became active. Scrolling the reader again allowed another section to become current. Ahmad 2331’s direct, neighboring-fragment and history cases also passed on this build at 390px and 1440px.
