# Soft Outline visual review

UX QA accepted the local candidate serving `client-D2uqa3j7.css` on November 28, 2026, after Functional QA's handoff. Review used Chromium at 390 × 900 and 1440 × 900 with the owner's [Soft Outline study](../explorations/item-actions/icon-studies.html) and [Margin ink action layout](item-actions.md). The owner's design choice supplies the visual reference for this change.

| Reader task and criterion | Result on the local build |
| --- | --- |
| Recognize common tools in site navigation, shelves, settings and supporting panels at both widths | Pass. The title and reading text remain primary. The navigation menu uses uniformly sized glyphs with their text labels and retains the chosen Hadith and Study silhouettes. The active and disabled carousel controls show different emphasis. [Menu](evidence/soft-outline/390-menu.png) · [Shelf](evidence/soft-outline/1440-hadith-shelf.png) · [Settings](evidence/soft-outline/390-settings-summary.png) |
| Read the Hadith action row, counts and focus at both widths | Pass. At the initial review, Bookmark, Note, Like, Reflections and Share aligned under the original rule with unselected ink #465851. The owner subsequently removed that rule. The five primary controls each measured at least 44 × 44 CSS px. Tabbing from Bookmark to Note produced a 2 px #185d96 focus ring. [Phone](evidence/soft-outline/390-actions-outline.png) · [Desktop](evidence/soft-outline/1440-actions-outline.png) |
| Recognize saved and liked reports, following and email subscription | Pass with local authenticated-response fixtures. Bookmark and Like filled when activated; the author profile changed from a person-plus and outlined envelope to a filled person with a check and a filled envelope. Labels remained visible. [Phone actions](evidence/soft-outline/390-actions-filled.png) · [Desktop actions](evidence/soft-outline/1440-actions-filled.png) · [Profile before](evidence/soft-outline/390-community-off.png) · [Profile after](evidence/soft-outline/390-community-on.png) · [Desktop profile](evidence/soft-outline/1440-community-on.png) |
| Distinguish inline expansion from the full Sharḥ destination | Pass. From Bukhari 1, More/Less expanded and collapsed both language columns. The original four-arrow link opened the first preview's own passage at `/sharh/arbain-ibndaqiq/bukhari:1`, and Back returned to Bukhari 1. Bukhari 41's RTL dictionary disclosure points up when open and down when closed. [Full view link](evidence/soft-outline/1440-sharh-closed.png) · [Less control](evidence/soft-outline/390-sharh-less.png) · [Definition closed](evidence/soft-outline/390-definition-closed.png) · [Definition open](evidence/soft-outline/390-definition-open.png) |
| Display shared, static-template, and generated controls without losing glyphs or overflowing on either viewport | Pass in the routes and visible states below. The browser found a computed image mask for every rendered icon with a nonzero box. Document width stayed within the viewport on all 40 visits. |

The walkthrough opened the two homepages, the Hadith catalog, Bukhari contents, Bukhari and Ibn Hisham §1.1, Bukhari 1 and 41, Sharḥ contents and Fatḥ al-Bārī passage 1, Quran reading and Mushaf page 42, Mudhakkir help, MCP, settings, Community feed, writer and profile, bookmarks and notebook. The Sharḥ contents visit covered its available shell, with populated outline state verified by Functional QA's fixture. The selected-state preview used local response fixtures, including a profile identity and relationship response. The phone and desktop screenshots record the rendered states in the tested browser.

## Enhanced native select

UX QA accepted the final static stylesheet `ux-foundations.css` (SHA-256 prefix `74a799022c23`) with the same client bundle. In the Community activity picker, keyboard opening reversed the Soft Outline chevron 180 degrees. The checked option showed the small Soft Outline check, with sufficient space between mark and label at both widths. The other choices retained their rows and Escape closed the menu. [390 px closed](evidence/soft-outline/390-picker-closed.png) · [390 px open](evidence/soft-outline/390-picker-open.png) · [1440 px closed](evidence/soft-outline/1440-picker-closed.png) · [1440 px open](evidence/soft-outline/1440-picker-open.png)


## Revised full-screen icon

UX QA accepted the owner's revised full-screen symbol on build `client-BI2QKuRk.css` at 390 px and 1440 px. A rounded square encloses two separated arrows on one diagonal. The frame, arrowheads, and gap between the arrows are visible in both placements at their rendered size of 15 × 15 CSS px. [Enlarged glyph](evidence/soft-outline/full-screen-glyph.png)

| Placement | Finished local behavior | Evidence |
| --- | --- | --- |
| Bukhari 1, first Sharḥ preview | The link inherits the supporting control's gray ink (#5e6068). The adjacent bilingual heading remains legible. More and Less use independent inline chevrons; the framed icon opens the full passage, and Back returns to the report. | [Phone](evidence/soft-outline/fullscreen-390-sharh.png) · [Desktop](evidence/soft-outline/fullscreen-1440-sharh.png) |
| Mushaf page 42, beside Print current page | The same mask inherits the darker toolbar ink (#20263a). Activating “Open full-screen book” with Enter opens the spread. The Close control returns the reader to the page. | [Phone](evidence/soft-outline/fullscreen-390-mushaf.png) · [Desktop](evidence/soft-outline/fullscreen-1440-mushaf.png) |

## Sharḥ preview heading

UX QA accepted the revised icon placement on `client-CcxDlrWo.css`. In Mishkat 1 the full-screen link sits immediately before Lamaʿāt al-Tanqīḥ. The spacing from the glyph to the title measures 5 CSS px at 390 px and about 8 px at 1440 px. The icon aligns with the English title; the Arabic title retains its own right-aligned line on phone and its separate column on desktop. The neighboring Mirʿāt al-Mafātīḥ uses the same placement.

[Phone, Lamaʿāt](evidence/soft-outline/390-lamaat.png) · [Desktop, Lamaʿāt](evidence/soft-outline/1440-lamaat.png) · [Phone, Mirʿāt](evidence/soft-outline/390-miraat.png) · [Desktop, Mirʿāt](evidence/soft-outline/1440-miraat.png)

On both viewports the review checked every preview heading in Mishkat 1, Ibn Majah 4166 and Bukhari 1, including the longer Al-Adhkar title. The icons and titles shared the same destination, remained adjacent without horizontal clipping, and kept Arabic within the heading. On the two records containing Lamaʿāt al-Tanqīḥ, Enter on the icon opened its own passage and Back returned to the report.
