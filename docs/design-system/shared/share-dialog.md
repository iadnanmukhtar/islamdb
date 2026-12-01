# Reader Share dialog

The Share control in a reader action row opens a chooser for that particular source. Use the established [Soft Outline icon family](item-actions.md) for the reader control and modal actions. The reference journeys below use Bukhari 1 and Baqarah 2:255 with the Khattab translation.

## Production comparison

| Component | Phone at 390 × 844 | Desktop at 1440 × 900 |
| --- | --- | --- |
| Share chooser | Bottom sheet, 351px wide, with a 12px gap below. A long source title wraps. Six primary actions sit above a separate row of six social destinations. | Centered white dialog, 560px wide. A pale tile distinguishes each primary action. Post uses a stronger accent. Social destinations use smaller icons and text. |
| Image preview | The toolbar spans the width. The framed image is 370 × 463px. A short title, Arabic and translation remain distinct from the source footer. | The image is 540 × 675px inside a gradient surround. Edit, language controls, output actions and Close sit above it. |
| Community post | A full-height editor opens with the caption, editable Markdown, link or image preview and posting controls. | The editor is 640px wide. The text draft includes Arabic and English where available. The source preview sits below it. |

The live Bukhari preview includes narrator references, colored Prophetic speech, grade, grader, book context and branding. The Quran preview uses the surah artwork, verse markers, translation attribution, an English visibility switch and a translator selector in edit mode. A history passage or a Sharḥ entry opens the five-action chooser. Its source title and links identify the passage or explanation that opened it.

Production screenshots from November 28, 2026 show the [Bukhari phone chooser](evidence/share-dialog/production-hadith-choices-390.webp), [Bukhari phone preview](evidence/share-dialog/production-hadith-image-390.webp), [Quran desktop preview](evidence/share-dialog/production-ayah-image-1440.webp) and [phone composer](evidence/share-dialog/production-hadith-post-390.webp). The [functional record](../../screens/shared/share-dialog.md) documents the individual output actions.

## Review criteria

- The source and its available actions are identifiable at both widths. The main actions carry more visual emphasis than external destinations.
- The preview preserves the bilingual hierarchy, source context and branding. Text sizes, edits and language choices affect the expected content. Long and sparse sources remain usable.
- Icons retain their approved treatment, including clear labels, selection state and visible keyboard focus. Pointer, keyboard and touch-sized layouts expose every action without overlapping controls.
- Closing each layer or navigating away returns a usable reader. The composer preserves the caption and identifies the source before submission.

UX QA accepted the Share chooser, editable image card and Community post composer on November 28, 2026. Owner design approval is pending for these three components. The established book Print dialog also passed the affected Tafsir and Mushaf return journeys.

## Finished-build checks

| Reader journey | Evidence |
| --- | --- |
| Open Share from Bukhari 1. Follow the primary actions, then the separate social row. | The [phone chooser](evidence/share-dialog/local-hadith-choices-390.webp) opens 12px above the viewport bottom. The [desktop chooser](evidence/share-dialog/local-hadith-choices-1440.webp) is 560px wide. The Post tile has a stronger tint. Keyboard focus uses a visible blue outline. |
| Open Image, edit either body, hide Arabic with its slider, remove the logo and dismiss the dialog. | On both widths the image preview returned focus to its original Share button. The [Bukhari card](evidence/share-dialog/local-hadith-image-390.webp) and downloaded PNG retained upright green speech, the bold blue grade, source context and branding. The exported file measured 1080 × 1350px. |
| Read the untitled Muslim 1757c homepage image. | A local fixture replayed the captured production record. The first candidate placed its 540px-wide card off screen at phone width. In the earlier preview the corrected card began 10px from the left and spanned 370px. Its [source footer](evidence/share-dialog/local-reminder-end-390.webp) was reachable by vertical scrolling. The current fixed-format card fits the full text within the selected dimensions. [Earlier clipping](evidence/share-dialog/review-long-preview-before.webp) |
| Open a five-action chooser from YQ Sirah 1, a Sharḥ or a Jalalayn explanation. | History and commentary retain their own source title and five primary actions. [History chooser](evidence/share-dialog/local-history-choices-390.webp) |
| Open Post from a hadith or Quran range, then switch between formatted text and Markdown. | The [phone composer](evidence/share-dialog/local-hadith-post-390.webp) occupies the viewport. On desktop it is 640px wide. Rich text and Markdown preserve an edited caption and emphasis. The selected Quran range supplies both languages. A generic Tafsir entry starts with an empty caption and source preview. Cancel and Escape restore reader focus. |
| Open Print from Jalalayn on Baqarah 2:255 and from a word on Mushaf page 42. | The [Tafsir dialog](evidence/share-dialog/local-tafsir-print-390.webp) selects section 23 for both bounds. The Mushaf flow produced the active leaf and returned focus to the selected ayah’s Share control at both widths. The browser print callback was observed in place of a physical printer. |
| Choose English visibility and translation in the Quran image editor. | The [phone editing toolbar](evidence/share-dialog/local-ayah-edit-390.webp) groups a one-line English switch with the translator selector and independent sliders. The [desktop card](evidence/share-dialog/local-ayah-image-1440.webp) keeps the surah artwork, verse marker and protected muted translator credit. Keyboard Space hides English and restores its previous 95% size. Escape returns focus to the selected ayah’s Share control. |

Reviewed in Chrome at 390 × 844 and 1440 × 900. Functional QA handed off `client-CHq2pl9r.js` with `client-BRw4Qtuv.css` for the corrected long preview, attribution, card typography, composer and printing. UX rechecked the final English switch on `client-Dq5fH_yi.js` with `client-DSQYgSoF.css`. Its label fits on one line in viewing and editing states at both widths. The switch has a visible keyboard ring, distinct checked and unchecked states and accessible name “English”. Device share sheets, physical print output and signed-in publication have the limits described in the functional record.

## Image format

A single outlined shape button immediately before Copy text switches between **Portrait (4:5)** and **Square (1:1)**. Portrait is the initial format. Its icon shows the current shape and its tooltip names both the current format and the next action. Switching formats fits the same content into the new frame. A long report uses smaller type to keep the entire excerpt, references, grade, source and logo inside the image.

| Acceptance criterion | Observed at 390 × 844 and 1440 × 900 |
| --- | --- |
| Find and operate the shape toggle | Its accessible name is “Square image format”. Its pressed state changes from false to true when Square is selected. A click, Space or Enter switches formats. A visible ring remains on the focused control. Escape closes the editor and returns focus to its Share button. |
| Inspect each format at both widths | A 370px-wide phone preview is 462.5px tall in Portrait and 370px tall in Square. At desktop width the card is 540 × 675px or 540 × 540px. All image actions and settings remain available. See the [phone portrait](evidence/share-dialog/shape-hadith-portrait-390.webp), [phone square](evidence/share-dialog/shape-ayah-square-390.webp) and [desktop square](evidence/share-dialog/shape-hadith-square-1440.webp). |
| Preserve editing state | Switching back to Portrait retained an edited title, logo removal, 95% Arabic sizing and the selected Quran translator. The credit remains distinct from the editable verse. [Quran editing controls](evidence/share-dialog/format-ayah-edit-390.webp) |
| Compare the actual file with the preview | Downloaded Bukhari 1 PNGs measured 1080 × 1350 in Portrait and 1080 × 1080 in Square at both widths. Khattab 2:255 and the long Muslim 1757c reminder also exported at 1080 × 1080. All bilingual text and the footer stayed inside the [long square card](evidence/share-dialog/format-long-square-390.webp). |

UX QA accepted the toolbar shape toggle on `client-DBGpAfyR.js` with `client-AwnV09AM.css`. The button, neighboring output actions and language controls fit both viewports. Earlier review covered the image sizes and responsive previews on `client-DqM9e094.js` with `client-D4d16aOY.css`. The long reminder used the captured production record in its local homepage fixture. Owner design approval for the control is pending.

## Midnight preview surround

The image editor uses the site’s Midnight gradient around the paper card in both formats. A pale highlight above the card fades into the gradient. The white toolbar remains visually distinct from the preview. The surround belongs to the editor; each exported image contains the paper card and its contents.

| Viewport | Portrait | Square |
| --- | --- | --- |
| 390 × 844 | [Bukhari 1](evidence/share-dialog/midnight-hadith-portrait-390.webp) | [Baqarah 2:255](evidence/share-dialog/midnight-ayah-square-390.webp) |
| 1440 × 900 | [Baqarah 2:255](evidence/share-dialog/midnight-ayah-portrait-1440.webp) | [Bukhari 1](evidence/share-dialog/midnight-hadith-square-1440.webp) |

UX QA accepted the Midnight surround on `client-MEtDB13f.js` with `client-CD9S5eqy.css`. At both widths the preview showed the full card, and its border remained distinguishable against the gradient. Keyboard selection, visible focus, title editing, translator changes, logo removal and focus restoration passed. Six downloaded PNGs, including both sizes of Bukhari 1 and square Quran cards, matched the previous format build pixel for pixel. The screenshots cover the owner-selected Midnight treatment.
