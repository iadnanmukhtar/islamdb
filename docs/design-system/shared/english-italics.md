# English italics

UX QA accepted the Literata Italic pairing with upright Inter Display at 390px and 1440px. Owner design approval is pending. Chrome loaded `client-9nKF4BQK.js` and the shared foundations stylesheet matching source SHA-256 `2fc98573e5d79e0fc04c6f77521d40dd58ca3ca0599986e642ae6f8a112cc7ba`.

| Placement | Expected behavior | Observed result |
| --- | --- | --- |
| [YQ Sirah 10](http://127.0.0.1:3006/yqsirah:10), translated quotation | Authored English emphasis uses Literata Italic inside the surrounding passage. | Pass. Chrome reported Literata Italic for “my” and Inter for surrounding English at 15px. The blue underlined source link remained legible at both widths. [Phone](evidence/english-italics/candidate-history-390.png) · [Desktop](evidence/english-italics/candidate-history-1440.png) |
| [Bukhari 1](http://127.0.0.1:3006/bukhari:1), Share → Image | Italic narrator text includes accented Latin while preserving the hierarchy of the attribution. | Pass. All 20 narrator glyphs used Literata Italic at 14px. Adjacent reference text used Inter. [Phone](evidence/english-italics/candidate-share-390.png) · [Desktop](evidence/english-italics/candidate-share-1440.png) |
| [Bukhari 41](http://127.0.0.1:3006/bukhari:41), report without English italics | Reader text, language controls and action icons retain their established treatments. | Pass. Inter rendered upright English, Kitab rendered Arabic, and the bookmark used its SVG mask. All three records fit both viewport widths. |

The [shared font declarations](../../../client/public/static/css/ux-foundations.css) pair the typefaces through the Inter Display family’s italic style. Ordinary English and transliterated names share the same treatment. Each reader placement continues to supply its own text size, weight, color and line height.

## English Prophetic statements

UX QA accepted the green English quotations on `client-DeiiQBaX.js` with `client-hgW-QRI9.css`. Owner design approval is pending. In Chrome at 390px and 1440px, Literata Italic rendered the English words, Inter Display rendered the upright narrator lead-in, and Kitab rendered the upright Arabic words and diacritics. The editorial corner brackets ˹ ˺ used the browser’s italic fallback. Each quotation fit its column at both widths.

| Record and placement | Result at both widths | Evidence |
| --- | --- | --- |
| [Bukhari 1](http://127.0.0.1:3006/bukhari:1), numbered detail | Pass. The green quotation uses Literata Italic at 15px in its existing color, #24670c. | [Phone](evidence/english-italics/prophetic-detail-390.png) · [Desktop](evidence/english-italics/prophetic-detail-1440.png) |
| [Bukhari §1.1](http://127.0.0.1:3006/bukhari/1/1), chapter reader | Pass. The same English quotation uses Literata Italic in the chapter’s #1b7b00 green. | [Phone](evidence/english-italics/prophetic-section-390.png) · [Desktop](evidence/english-italics/prophetic-section-1440.png) |
| Bukhari 1, Share → Image | Pass. The preview’s fitted quotation retains #1b7b00 and its English and Arabic text fits at both sizes. | [Phone](evidence/english-italics/prophetic-share-390.png) · [Desktop](evidence/english-italics/prophetic-share-1440.png) |
| [Hadith home](http://127.0.0.1:3006/), Bukhari 1 reminder | Pass with a controlled reminder response from the local numbered record. The embedded report uses the detail page’s green and English italics. | [Phone](evidence/english-italics/prophetic-reminder-390.png) · [Desktop](evidence/english-italics/prophetic-reminder-1440.png) |
| [Ibn Daqiq’s Sharḥ](http://127.0.0.1:3006/sharh/arbain-ibndaqiq/bukhari:1), expanded primary hadith | Pass. Opening the disclosure reveals the bilingual quotation with Literata Italic in English and upright Arabic, both #24670c. | Chrome rendered-font inspection |
| YQ Sirah 10 and Bukhari 41 | Pass. Ordinary emphasis in the historical quotation used Literata Italic. The sparse hadith’s unmarked English used Inter. | Chrome rendered-font inspection |
