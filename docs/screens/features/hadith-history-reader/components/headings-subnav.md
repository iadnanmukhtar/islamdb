# Headings in the book reader

The Headings bar identifies the current chapter, section or subsection while reading. Activating the row opens the outline. The right side updates as the reader crosses a heading in either direction. A long title fits on one line, with its full wording available from the outline.

| Reader | What to check |
| --- | --- |
| [Bukhari §1.1](http://127.0.0.1:3006/bukhari/1/1) | The long opening title fits on a phone alongside Headings. The picker retains both languages’ original section destinations. |
| [Ibn Hisham §1.1](http://127.0.0.1:3006/ibnhisham/1/1) | Moving into §1.2 changes the heading to Ibn Hisham’s method. Return to §1.1 to see the genealogy title. |
| [Bukhari §65.2](http://127.0.0.1:3006/bukhari/65/2) | Several subsections share one reader URL. The active title follows each one even when the URL pathname stays the same. Later headings open on the page that contains them. |
| [Nawawi 40 chapter 1](http://127.0.0.1:3006/nawawi40/1) | This work has flat chapters. The picker offers the chapters directly. |

Print book is available inside the Headings picker. The same print dialog can be opened from a passage’s Share action. [Print behavior](book-print.md)

## Functional acceptance

Functional QA accepted build `qV8IF89z`. On Bukhari and Ibn Hisham, the attached bar stayed directly below the masthead while scrolling at 390px and 1440px. The long Bukhari title truncated on the phone and retained its full title. Ibn Hisham’s active title followed scrolling in both directions, selection, Back and Forward. Closing the print dialog returned keyboard focus to Headings. Escape closed the open picker and returned focus to its control.

The Bukhari §65.2 outline had 53 selectable subsection headings. All 39 links to the first page and 14 to the second matched a heading mounted on that page. The outline omits the empty §65.2.2, which has no corresponding heading in the reading stream. When reading past nested headings with the picker open, its highlighted row remained in view. Flat chapters on Nawawi 40 linked directly to the next chapter. Numbered Bukhari detail retained its own navigation.

The five [Headings browser tests](../../../../../client/tests/reader-headings.spec.ts) and seven adjacent print, pagination, rail, language-size and keyboard regressions passed. Live Bukhari and Ibn Hisham used the earlier Sections picker. The attached Headings bar follows the owner’s requested local design.
