# Tafsir passage browsing

Readers can open a tafsir from an ayah, compare another author’s explanation of the same verse, and return to a focused ayah within a grouped passage. The owner-approved floating book switcher presents the active work, book search and a choice between English/bilingual and Arabic-only tafsirs. The selected work keeps its canonical passage boundaries. [Shared switcher design and review](../../shared/commentary-book-switcher.md) · [Jalalayn on Baqarah 2:255](http://127.0.0.1:3006/quran/tafsir/jalalayn/quran:2:255)

## Passage review

The comparison uses the same commentary and ayah on Quran Unlocked and the local passage reader at 390 × 850 and 1440 × 850. The reviewed journey begins at the work’s contents or a direct passage URL and continues through the explanation, its notes, other works and neighboring entries.

| Reference record | What changes in this state |
| --- | --- |
| Mokhtasar 2:143 | The surah heading shows the Madani icon. The shared Hadith section heading identifies 2.10.1. Continuing to 2:144 introduces subsection 2.10.2. The linked ayat use the regular Hafs face. Searching the floating picker for Tabari or Mokhtasar finds either work from the current language list. [Phone](evidence/local-390-mokhtasar-2-143.webp) · [Desktop](evidence/local-1440-mokhtasar-2-143.webp) |
| Tabari 1:1 | The Arabic commentary has 45 note references and 45 endnotes. The source ayah links to Quran 1:1. The Translations dialog opens on that ayah. The passage has three reflections. [Phone](evidence/live-390-tabari.webp) |
| Ibn Kathir 1:1 | Six authored English subheadings introduce sections of a long bilingual commentary. English and Arabic occupy parallel columns on desktop and stack on phones. The article has 138 notes. The following article on 1:2 has its own eight English subheadings and 38 notes. [Desktop](evidence/live-1440-ibnkathir11.webp) |
| Ibn Kathir 114:2 | The canonical entry covers 114:1–6, with 114:2 retained in the URL. An authored introduction precedes the six linked ayat. The passage has zero reflections. [Phone](evidence/live-390-group.webp) |
| Easy Tajwid 1:1 and 111:1 | The former retains the verse and identifies the absence of commentary. The latter displays the available English explanation. |
| Tabari 1:0 and 1:9 | The former displays the isti‘ādhah and an empty commentary message. The latter returns HTTP 416. An unknown work returns HTTP 410 on the reference site. |
| Mokhtasar 1:1 | Scrolling into the continuation changes the current URL to 1:2. The previous passage opens 1:0. On desktop the outline identifies the active Quran subsection and links to the adjacent surah. |

UX QA checks the source and its structure, normal and direct entry, focused work switching, history, neighboring passages, translations, prints, reflections and the reading hierarchy at each width. The comparison uses the [shared commentary switcher](../../shared/commentary-book-switcher.md), [book headings](../../shared/book-headings.md), [item actions](../../shared/item-actions.md) and [language controls](../../shared/language-columns.md).

### Finished reader

Independent UX QA accepted Tafsir passage browsing on client-B5jXjoWy at 390 × 850 and 1440 × 850 after retesting the English-only note permalink against the restarted API. The independently reviewed components and owner decisions are:

| Component | Verification | Owner design decision |
| --- | --- | --- |
| [Passage context and actions](components/passage-context.md) | The surah heading, crumbs, source citation, bookmark and note identify the correct work or ayah. The Quran navigation drawer releases its backdrop and scrolling. | Approved 2026-11-30 |
| [Authored commentary, language controls and notes](components/commentary.md) | Matched Tabari’s 45 notes and Ibn Kathir’s 138 notes and six English subheadings. Checked independent English/Arabic controls, single-language and empty variants. Easy Tajwid 111:1 opened its production English-only note permalink and returned to its source marker. Note targets settled at y233–234 on phone and y251–252 on desktop, below the floating work picker. | Approved 2026-11-30 |
| [Shared rail, Headings and adjacent passage navigation](components/reading-navigation.md) | Checked destinations, active position, work switching, adjacent entries and browser history. The active late-Baqarah heading came into view within the desktop rail while the page remained at its opening. | Approved 2026-11-30 |

| Record or interaction | Comparison and local result |
| --- | --- |
| Contents → Ibn Kathir 1:1 → Back | The linked bilingual article opened. Back restored the selected Surahs view and visible link on both widths. |
| Ibn Kathir 114:2 → Tabari → Back/Forward | Both works retained 114:2 inside their canonical range. All six ayat had separate Quran links. An invalid focus accompanying the requested verse was corrected to 114:2. |
| Ibn Kathir 1:1, secondary subsection | Both local Headings and the desktop rail use the subsection’s own start. Its rail link opened 1:6, Back restored 1:1 and Forward selected the correct row at 1:6. The production link opened the parent instead. |
| Mokhtasar 1:1–3 | Downward scrolling loaded the following authored entry and updated the URL and next link. Scrolling upward loaded the previous entry. A single work picker remained clickable below the sticky toolbar. |
| Ibn Kathir 2:286 | The active desktop subsection sat at y786 in the y308–829 list after the rail scrolled 7,131px. On phones the Headings menu identified the active row. |
| Ibn Kathir 1:1 and Mokhtasar 1:1, actions | Guest actions provided sign-in feedback. Sharing named Ibn Kathir 1:1 and opened its print range controls. A signed-in browser fixture posted a reflection with the correct Mokhtasar citation. |

Browser checks used Chrome on macOS at phone and desktop viewport sizes. Signed-in evidence used a local fixture. Physical phone and screen-reader behavior were outside this review.
