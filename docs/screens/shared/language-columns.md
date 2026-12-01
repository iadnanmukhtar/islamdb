# English and Arabic column controls

A bilingual group starts with both languages visible unless the chapter reader has a saved selection. Each eye button names its language and exposes its pressed state. Hiding a language expands the remaining column. In an independently controlled card or outline, activating the only visible language swaps to the other language. In the chapter reader, the last visible language stays selected and its button is disabled. Showing the hidden language restores both. Keyboard activation uses the same behavior as a click.

| Consumer | Scope of a change |
| --- | --- |
| [Hadith and history book contents](../features/hadith-book-contents/README.md) | Chapter title controls affect the table. The selection is restored on Back. Single-language rows occupy the available title space. |
| [Book-specific reminder](../features/hadith-book-contents/components/book-reminder.md) | Reminder controls affect the current numbered passage or report. The chapter table keeps its own selection. |
| [Hadith card](hadith-card.md) | Report controls affect that individual card in a reminder, numbered report or related-report list. Sibling reports retain their own state. |
| [Hadith and history section reader](../features/hadith-history-reader/components/section-reader.md) | The section controls update all passage columns and introductions, persist across reload, and apply when neighboring segments load. A single-language passage keeps its supplied text visible. |

Functional QA verified both directions of the final-visible-language swap, keyboard activation and independent outline/reminder state on Bukhari and Islamic History at 390px and 1440px. YQ Sirah’s monolingual outline and topic omitted the unavailable controls. A controlled mixed-language outline retained links for single-language sections and subsections.

[Shared controls](../../../client/src/features/hadith/language-columns.tsx) · [Contents tests](../../../client/tests/book-browsing.spec.ts) · [Report-level regressions](../../../client/tests/study.spec.ts)

## Stand-alone eye controls

Functional QA accepted `client-CvGaM2G4.css` at 390px and 1440px. Chrome measured a 44 × 44px clickable area, transparent background, zero-width border and no shadow on the primary and related cards of [Bukhari 41](http://127.0.0.1:3006/bukhari:41), [Bukhari contents](http://127.0.0.1:3006/bukhari), [Bukhari §1.1](http://127.0.0.1:3006/bukhari/1/1), [Ibn Hisham §1.1](http://127.0.0.1:3006/ibnhisham/1/1) and the [Sharḥ commentary reader](http://127.0.0.1:3006/sharh/arbain-ibndaqiq/bukhari:1). The surface stayed transparent when hovered and when a language was hidden. Keyboard focus displayed an outline. Enter hid the English text and changed the eye to its slashed form. Space restored it.

The ten focused browser regressions covered independently controlled homepage, contents and related report cards, persistence between chapter segments and across reload, the disabled final language in a section reader, and English-only Sirah. Quran scripture selection and the shell’s Practice shortcut have different roles. The eye in [Mushaf Practice](http://127.0.0.1:3006/quran/page/42?memorize) still reveals or hides the words on a printed page.

## Language letter beside the eye

Functional QA accepted `client-B0NQCa-l.css` at 390px and 1440px. In the Bukhari 146 related card under [Bukhari 6240](http://127.0.0.1:3006/bukhari:6240#similar), the English control starts at the left edge with A beside its eye. The Arabic control starts at the right edge with ض beside its eye in Arabic reading order. Each letter sits 3px from its eye. Each target measures 44 × 44px. Both letters stay visible when Enter hides their own language and when Space restores it. The pressed state and slashed eye identify the hidden column.

The same checks passed on [Bukhari 146](http://127.0.0.1:3006/bukhari:146), the related cards of [Bukhari 41](http://127.0.0.1:3006/bukhari:41), Bukhari contents, Bukhari §1.1, Ibn Hisham §1.1, and full Sharḥ. The phone Sharḥ layout stacks commentary languages and places each control against its own language block’s outer edge.

## Sharḥ language controls across reading placements

Functional QA accepted `client-D4d16aOY.css` and `reader-BxcTLN_b.js` in Chrome at 390px and 1440px. Enter and Space hid and restored each language, updating the eye and pressed state. A choice in one explanation affected only its text. The parent hadith and adjacent explanations kept their languages.

| Local reading placement | Evidence |
| --- | --- |
| [Bukhari 1](http://127.0.0.1:3006/bukhari:1#explanations) | Entries 87429 and 87563 had independent controls. Arabic-only entry 85891 showed the source without toggles. Arabic More and Less worked after hiding English. The full-screen link opened the corresponding numbered commentary. |
| Expanded homepage reminder | A replay of Bukhari 1 exercised both controls inside the open reminder. Removing the Arabic field from entry 87563 in the local fixture produced an English-only explanation without toggles. |
| [Bukhari §10.54](http://127.0.0.1:3006/bukhari/10/54) | Heading commentary 3272 initially followed the saved section language. Restoring English inside the explanation kept the saved section choice intact. Reload restored that choice, and changing the section preference updated the explanation. |
| [Full heading commentary](http://127.0.0.1:3006/sharh/bukhari-ibnhajar/heading/3272) | The section preview opened the matching passage. Both controls worked by keyboard and Back returned to the section. |
| [Numbered full Sharḥ](http://127.0.0.1:3006/sharh/arbain-ibndaqiq/bukhari:1) | Both existing language controls worked. [Ibn Ḥajar on Bukhari 41](http://127.0.0.1:3006/sharh/bukhari-ibnhajar/bukhari:41) showed Arabic-only entry 99676 without toggles. |
