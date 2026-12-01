# Language column controls

**Proposed placements in the book outline and numbered book reminder. Owner approval pending.** The approved Hadith home reminder and numbered report supply the visual and interaction reference.

Each column has one transparent 44 × 44 px language control. The English control places A at the left edge and the 20 px Soft Outline eye immediately to its right. The Arabic control places ض at the right edge and the eye immediately to its left. Each letter stays visible when the eye changes state. The control uses the reading surface behind it, with zero border and shadow. The eye and its letter share the body’s gray ink. Pointer hover gives the 44 px target a pale Midnight background. Keyboard focus adds a 2 px blue outline. The eye buttons sit over the language columns they control. An open eye indicates visible text. A crossed eye indicates hidden text. The accessible action names change between Show and Hide, and the pressed state follows visibility. Activating the last visible language switches to the other language.

The outline, numbered detail and reminder each have their own state. A bilingual outline keeps a title available for rows that have only one language. The English-only YQ Sirah outline and passage reminder omit the pair of controls. Keyboard activation and pointer activation follow the same transitions.

| Placement | Review route or record |
| --- | --- |
| Hadith and history book outline | Bukhari and Ibn Hisham chapter titles |
| Contents reminder | Bukhari report, a numbered Islamic History reminder and English-only YQ Sirah reminder |
| Shared hadith card | Hadith home reminder, numbered report, and related reports |

The [section reader](../features/hadith-history-reader/components/section-reader.md) has a shared language choice. Its two eye buttons sit above the reading text. They control the section’s introductions, passage titles and text, including records added by scrolling. When one language remains, its visible eye is disabled and named accordingly. Restoring the other language re-enables both eyes. The choice persists across reloads and single-language records continue to show the available text.

[Book contents design and evidence](../features/hadith-book-contents/README.md) · [Language controls](../../../client/src/features/hadith/language-columns.tsx)


## Standalone eye review

UX QA accepted the revised treatment on `client-CvGaM2G4.css` and `reader-CJrrNHgm.js` at 390 px and 1440 px. The open and slashed silhouettes remained legible beside English and Arabic text. The background stayed transparent during hover and activation. Keyboard activation restored hidden text and its open eye.

| Placement | Outcome and evidence |
| --- | --- |
| Numbered Hadith and related cards | On Bukhari 1 the eyes aligned to the two reading columns. Hiding English revealed the slashed eye. The related report controls updated their own card. [Phone visible](evidence/language-columns/390-report-on.webp) · [Phone hidden](evidence/language-columns/390-report-off.webp) · [Keyboard focus](evidence/language-columns/390-report-focus.webp) · [Desktop visible](evidence/language-columns/1440-report-on.webp) · [Desktop hidden](evidence/language-columns/1440-report-off.webp) |
| Book outline and reminders | The Bukhari outline and its reminder responded independently. Both controls were present on the Hadith home reminder in the reviewed local sessions. The English-only YQ Sirah outline omitted the pair. [Desktop outline](evidence/language-columns/1440-contents-on.webp) |
| Section reading | Bukhari and Ibn Hisham §1.1 each showed the same pair. Hiding English left the crossed eye available to restore it and dimmed the disabled Arabic eye. [Phone section reader](evidence/language-columns/390-section-off.webp) |
| Sharḥ reading | The English and Arabic commentary sections in Fatḥ al-Bārī on Bukhari 1 used the same standalone glyphs and focus treatment. [Desktop commentary](evidence/language-columns/1440-sharh-on.webp) |


## Lettered language eyes

UX QA accepted the revision on `client-B0NQCa-l.css`. The A and ض identify the English and Arabic controls before the reader interacts with them. Each letter touches the outer edge of its column and has a 3 px gap to the eye. The icon, letter and surrounding target form a single focusable control. Hiding the column crosses the eye while retaining the same letter, position and target dimensions.

| Review record | Phone, 390 px | Desktop, 1440 px |
| --- | --- | --- |
| Bukhari 146 inside Similar Hadiths on Bukhari 6240 | [Both visible](evidence/language-columns/letter-390-related-visible.webp) · [English hidden](evidence/language-columns/letter-390-related-hidden-en.webp) | [Both visible](evidence/language-columns/letter-1440-related-visible.webp) · [English hidden](evidence/language-columns/letter-1440-related-hidden-en.webp) |
| Numbered Bukhari 146 | [Arabic hidden](evidence/language-columns/letter-390-report-hidden-ar.webp) | [Arabic hidden](evidence/language-columns/letter-1440-report-hidden-ar.webp) |
| Additional consumers | [Bukhari outline](evidence/language-columns/letter-390-contents-visible.webp) | [Fatḥ al-Bārī commentary](evidence/language-columns/letter-1440-sharh-visible.webp) |

The browser checks also exercised the Bukhari contents reminder, Bukhari and Ibn Hisham section readers, both full Sharḥ controls and English-only YQ Sirah. The controls retained transparent backgrounds, zero border and shadow, and a 2 px blue keyboard focus outline. Enter restored the hidden language. The English-only outline continued to omit the controls.


## Sharḥ previews and full explanations

A bilingual explanation has its own A and ض eye controls above the commentary body. Hiding one language expands the other across the available width. The letter and slashed eye remain accessible to restore a hidden language. The source title, full-reading link and More/Less disclosure have distinct purposes. An explanation supplied in a single language shows that text across the available width.

| Component | Phone, 390 px | Desktop, 1440 px |
| --- | --- | --- |
| Bukhari 1, first attached explanation | [Visible columns](evidence/language-columns/sharh-390-detail-start.webp) | [Visible columns](evidence/language-columns/sharh-1440-detail-start.webp) |
| Expanded home reminder, Bukhari 1 fixture | [English hidden](evidence/language-columns/sharh-390-reminder-en-hidden.webp) | [Visible columns](evidence/language-columns/sharh-1440-reminder-start.webp) |
| Bukhari §10.54 heading explanation | [Phone preview](evidence/language-columns/sharh-390-chapter-start.webp) | [Desktop preview](evidence/language-columns/sharh-1440-chapter-start.webp) |
| Full Fatḥ al-Bārī heading explanation 3272 | [English hidden](evidence/language-columns/sharh-390-heading-en-hidden.webp) | [Bilingual passage](evidence/language-columns/sharh-1440-heading-start.webp) |

UX QA accepted `reader-BxcTLN_b.js` and `client-D4d16aOY.css`. Pointer and Enter input hid and restored text while preserving the A/ض marks and 44 × 44 px transparent targets. The controls affected only the selected explanation on the report and the expanded reminder. More/Less and full-passage links worked on the previews. Checks also covered the full Fatḥ al-Bārī passage for Bukhari 1 and the Arabic-only attached commentary on Bukhari 146. [Single-language example](evidence/language-columns/sharh-390-sparse-start.webp)
