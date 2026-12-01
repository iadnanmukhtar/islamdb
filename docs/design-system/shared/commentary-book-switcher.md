# Floating commentary book switcher

The owner approved the shared floating commentary book switcher for Tafsir and Sharḥ, including its position and clickability after changing Sharḥ works on phone and desktop.

Both passage readers use the same disclosure to compare works at the current reference. The compact white trigger shows a book icon, “Switch tafsir” or “Switch explanation”, the selected work, and a disclosure chevron. Its 44px minimum height and visible keyboard outline remain available as it floats below the site header and applicable heading controls. The reading and navigation controls remain reachable alongside it. [Shared component](../../../client/src/features/reader/commentary-book-switcher.tsx) · [Position and styling](../../../client/src/features/reader/commentary-book-switcher.css)

The opened panel overlays the reading column. Its search accepts book and author information. A clear button restores the options and focuses the field. The selected option has a tinted background and a current-page state. Long lists scroll within the panel. Escape closes it and returns focus to the disclosure. Clicking outside dismisses it.

Tafsir presents English/bilingual or Arabic-only works, with accessible small, medium or large indicators where the catalog supplies them. The active book remains available when disabled in device preferences. Its own link preserves the full range and any in-range focused ayah. Another work opens the focused ayah when supplied, otherwise the start of the passage. Sharḥ presents explanations available at the current narration or source heading. Loading the next narration updates the choices. A single-work passage displays its attribution directly. [Tafsir reader](../features/tafsir-passage/README.md) · [Sharḥ reader](../features/sharh-browsing/components/navigation.md)

## UX verification

UX QA accepted `client-CDEIur8v.js` with `client-BOECIkww.css` at 390px and 1440px. The production Tafsir trigger stayed below the header on scroll. Production Sharḥ’s trigger scrolled away. The owner requested a floating control for both.

| Criterion | Final guest Chrome result |
| --- | --- |
| Reach the floating trigger and read the passage on both widths | Pass. Both triggers remained clickable after scrolling 1,100px, below the masthead and relevant navigation. The menu stayed within the reading surface. At 390 × 664, Tabari’s 43-option menu scrolled internally to its last book without moving the page. |
| Recognize the selected book, explore and narrow the list | Pass. All 14 English/bilingual and 43 Arabic-only Tafsir options on Jalalayn 2:255 matched live order, labels, work links and size indicators. All seven choices and destinations matched live for Fatḥ al-Bārī on Bukhari 1. Arabic author search found ʿUmdat al-Qārī. Empty search, clearing, keyboard opening, Escape focus restoration and outside dismissal worked. A guest preference fixture hid Asbab and preserved the selected Jalalayn. |
| Switch at the active narration or source heading | Pass. Scrolling into Bukhari 2 changed all four work links to narration 2. Switching to ʿUmdat al-Qārī and using Back and Forward retained the work and narration. Mukhtar heading 3271 opened Dalīl al-Fāliḥīn’s own explanation of the same heading, entry 1700. |
| Preserve a focused ayah through a work change and history | Pass. In six settled switch/Back/Forward cycles across the two widths, Ibn Kathir 2:8–9 focused on 2:9 opened Mokhtasar 2:9. Back restored the grouped passage and focus. Forward restored Mokhtasar 2:9. |
| Distinguish single coverage and retrieval failure | Fixture. The single-work Fatḥ al-Bārī response showed the bilingual attribution and omitted the chooser on both widths. After an injected catalog failure on the normal Read tafsir path, Retry loaded the book choices successfully. |

| Browser view | Phone | Desktop |
| --- | --- | --- |
| Sharḥ open | [390px](evidence/commentary-switcher/sharh-390-open.webp) | [1440px](evidence/commentary-switcher/sharh-1440-open.webp) |
| Sharḥ after scroll | [390px](evidence/commentary-switcher/sharh-390-float.webp) | [1440px](evidence/commentary-switcher/sharh-1440-float.webp) |
| Tafsir open | [390px](evidence/commentary-switcher/tafsir-390-open.webp) | [1440px](evidence/commentary-switcher/tafsir-1440-open.webp) |
| Tafsir after scroll | [390px](evidence/commentary-switcher/tafsir-390-float.webp) | [1440px](evidence/commentary-switcher/tafsir-1440-float.webp) |

Production phone comparisons used the same references. [Fatḥ al-Bārī](evidence/commentary-switcher/ps390.webp) · [Jalalayn](evidence/commentary-switcher/pt390.webp). Signed-in preferences and physical devices fall outside this review.

## Returning to the chooser after changing Sharḥ

The owner reopened floating behavior after a work change. On `client-CDEIur8v.js`, opening ʿUmdat al-Qārī on Bukhari 1 directly produced a usable sticky control. Selecting that same work from Fatḥ al-Bārī put the control behind the Headings bar at each of 200px, 1,200px and 2,400px of scroll. A pointer at the center of the apparent trigger reached Headings. The earlier review covered switching works and floating on initial entry separately.

| ʿUmdat al-Qārī on Bukhari 1 after scrolling 2,400px | Phone | Desktop |
| --- | --- | --- |
| Original build, direct load | [390px](evidence/commentary-switcher/before-direct-390.webp) | [1440px](evidence/commentary-switcher/before-direct-1440.webp) |
| Original build, after changing works | [390px](evidence/commentary-switcher/before-switched-390.webp) | [1440px](evidence/commentary-switcher/before-switched-1440.webp) |
| Corrected build, after changing works | [390px](evidence/commentary-switcher/after-switched-390.webp) | [1440px](evidence/commentary-switcher/after-switched-1440.webp) |

UX QA accepted the correction on `client-9nKF4BQK.js`. On Bukhari 1, the top of the 44px trigger stayed at 105px on phone and 115px on desktop across all three scroll depths. Direct entry, switching from Fatḥ al-Bārī to ʿUmdat al-Qārī, switching back, browser Back and browser Forward all produced the same position and accepted a pointer click without moving the page. Scrolling the switched ʿUmdat reader into Bukhari 2 exposed four explanation links for that narration. On Tafsir, selecting Mokhtasar from Jalalayn on Baqarah 2:255 and scrolling 1,100px left the switcher clickable at both widths.
