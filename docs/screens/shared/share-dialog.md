# Shared reader Share dialog

Use Share beside the record being read. The first dialog identifies the source and offers Image (where supported), Post, Text, Copy link, Print and More…. The second row offers Facebook, WhatsApp, Telegram, Threads, X and Reddit. A numbered Hadith and a selected Quran ayah or range support Image. History, introductions and individual Sharḥ entries share their own source without an Image action.

## Production reference

Observed in Chrome on November 28, 2026, using the public Hadith Unlocked and Quran Unlocked readers. The source templates and action contracts are indexed in the sibling [sharing and printing feature guide](../../../../hadithdb/docs/features/sharing-and-printing/README.md).

| Record and state | Reader-visible outcome |
| --- | --- |
| Bukhari 1, 390px | The chooser names the report. Its Image card shows the title, Arabic and English references and narrators, both bodies, Agreed Upon (Bukhārī), book/chapter/section breadcrumb, site and logo. Text copies the title, bodies, reference and site. |
| Hadith home, 1440px | The live reminder displayed Bukhari 6397. The chooser fell back to the reference for this untitled report. The preview showed its bilingual narrator and bodies, Sound (Bukhārī), Invocations chapter, section and branding. A second capture selected Muslim 1757c, an untitled report with Sound (Muslim) and a chapter and section on war booty. The local reminder fixture replays this second record. |
| Riyad 1 | Copy link and Post use Riyad 1. The English post caption ends with the same virtual reference. |
| Ibn Hisham 1, 1440px | The item chooser displayed the genealogy title, five primary actions and six social actions. |
| Ibn Hisham §1.1 introduction and Riyad §1.1 heading commentary | Copy link preserves the introduction or commentary fragment. Post opens a same-page editor with an empty caption and source preview. |
| Khattab, Baqarah 2:255 and 2:255–257, 1440px | Copy link targets the Quran range. Post targets the selected edition and range, with normal Arabic and a separate translator credit. Image shows the surah artwork, verse numbers and Khattab text. Edit reveals the translator selector. |
| Bukhari 1 image editing | Editing the title, choosing Done editing, closing and sharing again shows the edited title in the chooser during the same visit. |
| Bukhari 1 and Khattab 2:255 Post | A guest can edit the caption in place, inspect the source and cancel. Authentication is needed to publish. No post was sent to production during review. |

The image toolbar sizes Arabic and the translation independently. Zero hides the corresponding language. The Quran English switch restores the last nonzero size. Edit enables editable card text and logo removal. Copy image writes a PNG where supported. Share image invokes the system share picker where file sharing is supported. Either action can download a PNG when its device capability is absent. Production renders at 1080 pixels wide. Print closes the chooser first and opens the book range dialog when available.

## Image format

In Image, use the **Square image format** toolbar button to switch between **Portrait (4:5)** and **Square (1:1)**. A fresh card starts in Portrait with the toggle unpressed. Press it once for Square and again for Portrait. The preview updates immediately. Its Arabic, translation, source details and footer fit the selected frame. Long bilingual reports use smaller text to fit the entire record. Both sizes keep the current edits and language visibility. The same selected frame supplies Copy image, Share image, downloaded PNGs and Community image posts.

Functional QA accepted the toolbar toggle on [the local reader](http://127.0.0.1:3020/muslim:1757c), client-DBGpAfyR.js and client-AwnV09AM.css. Four affected tests passed in 6.4 seconds, including pointer and keyboard activation, accessible pressed state, and the resulting PNG dimensions. On the earlier format-control build, client-DqM9e094.js and client-D4d16aOY.css, all 19 [Share browser regressions](../../../client/tests/share-dialog.spec.ts) passed together in 26.1 seconds.

| Example URL or record | Condition | Expected behavior | Finished build | Result |
| --- | --- | --- | --- | --- |
| Muslim 1757c, 390px | Long bilingual report, both formats | Keep both complete bodies and the footer inside the chosen frame. | Browser bounds and independent preview-to-file comparison confirmed that the text, attribution, site and logo fit. Actual downloaded PNG dimensions were 1080 × 1350 in Portrait and 1080 × 1080 in Square. | Pass |
| Khattab, Baqarah 2:255, 1440px | Edit English, turn Arabic off, copy Square, then switch back and share Portrait | Preserve the edited body, Khattab attribution, language state and source. | The clipboard received a 1080 × 1080 PNG. The native-share fixture then received a 1080 × 1350 PNG titled `quran:2:255`. Copy text and Copy link retained their correct contents. | Browser capability fixture |
| Khattab, Baqarah 2:255 | Translator choices load after editing begins | Loading the list preserves the existing draft in both formats. | Held the translation catalog response, edited English, switched to Square, then released the request and returned to Portrait. The copied text retained the edit and translator credit. | Delayed API fixture |
| Bukhari 1 | Post a Square image and retry after a publishing error | Use the selected PNG and retain the source link. | The authenticated fixture received a single 1080 × 1080 PNG upload. Both publish attempts used the same caption, media reference and Bukhari 1 URL. | Authenticated API fixture |

## Image preview backdrop

Functional QA accepted the preview backdrop on [Bukhari 1](http://127.0.0.1:3018/bukhari:1), client-MEtDB13f.js and client-CD9S5eqy.css. The area around the white card uses the site’s midnight gradient with a subdued highlight at the top. At 390px and 1440px, we switched between Portrait and Square, edited the title and dismissed the dialog with Escape. Focus returned to Share. All four downloaded PNGs matched the preceding build pixel for pixel. Three focused tests passed, covering the long bilingual card, image edits and Quran exports.

## Acceptance checks

1. Each consumer keeps its own source title, record text, source URL, fragment and language identity across direct entry and navigation.
2. Editing text, changing a translator, adjusting sizes or removing the logo affects the intended card and its subsequent output.
3. Copy, share, Print and Community actions use the appropriate payload and destination. Clipboard or native capability failures leave a working reader.
4. The two dialogs work at phone and desktop widths. Dismissal or navigation preserves focus, scrolling and the approved Soft Outline action buttons.

## Functional acceptance

Functional QA accepted the [local reader](http://127.0.0.1:3014/bukhari:1) with client-Dq5fH_yi.js and client-DSQYgSoF.css. On this build, all sixteen [Share regression cases](../../../client/tests/share-dialog.spec.ts) and five affected Hadith and History reader, printing and image export cases passed together in 19.8 seconds. Keyboard testing at 390px and 1440px confirmed that Space toggled the English switch and restored the visible text and slider. The switch label stayed on one line at both widths.

| Example URL or record | Condition | Production expectation | Finished build | Result |
| --- | --- | --- | --- | --- |
| Bukhari 1 | Edit title, remove logo and set Arabic to zero | Visible bodies determine copied text. The same report retains its edited preview during the visit. | Copied the edited title and English, omitted Arabic, preserved the title when sharing again, and restored the original after reload. | Pass |
| Riyad 1 | Virtual report | Chooser and all six external destinations identify Riyad 1. Post uses the Arabic and English body with the virtual reference. | Confirmed each encoded external destination, both bodies, trailing reference, editable caption and focus after cancellation. | Pass |
| Hadith home, Muslim 1757c | Untitled, letter-suffixed reminder | Reference replaces the absent title. Image shows the Arabic suffix, grading and source context. | Replayed the captured report on the local homepage and checked ١٧٥٧ج, Sound, Muslim and Jihād and Expeditions. | Fixture |
| Ibn Hisham §1.1, records 1 and 2 | Adjacent historical items | Each opens a five-action chooser and shares its numbered passage. | Checked both destinations, generic copied text, absence of Image and keyboard dismissal. | Pass |
| Jalalayn on Baqarah 2:255 | Generic commentary | Share preserves the commentary URL. Post has a link preview and starts with an empty caption. | Verified source title, destination, caption and five-action chooser. | Pass |
| Khattab on Baqarah 2:255 | Single ayah and its surrounding passage | Individual Share identifies 2:255. Passage Share opens the image-capable range 2:254–260. | Verified both references, local links and restored focus. IslamDB uses its native canonical `/quran:2:255` for an unscoped link. | Pass |
| Khattab on Baqarah 2:255–257 | Explicit edition and three ayahs | Plain text retains all three verse markers and translator credit. Post uses the reader edition and range. | Verified verse markers, public Arabic text, attribution, edition URL and absence of private-use glyphs from the post. | Pass |
| Khattab on Baqarah 2:255 | Choose Saheeh International in Image | The card uses the image edition. Post from the chooser returns to Khattab. | Confirmed Saheeh attribution in copied text without raw footnote markers, size 95 → off → 95, and Khattab attribution and link in the composer. | Pass |
| Bukhari 1 | Generated translation service fails, then offers English and French | When enabled, the language menu supports recovery and changes which bodies are copied. | Retried the failed request, selected French, deselected English and retained Arabic in copied text. Public production had the generated-language control disabled. | Fixture |
| Bukhari 1 | Native cancellation, unavailable share sheet, denied clipboard and Print | Cancellation leaves the chooser usable. Print closes it before opening browser printing. | Confirmed actionable feedback and dialog state when the print callback ran. | Browser capability fixture |
| Bukhari 1 | Guest Markdown draft | Cancel and reopen the same source to resume the caption. Authentication is requested on submission. | Reopened a formatted guest draft, confirmed its retained contents and received the sign-in prompt with the draft intact. | Pass |
| Bukhari 1 | Submit text or image, fail and retry | Keep the caption and source. Reuse the uploaded image. Show publication or moderation outcome. | Retried text as a pending note and image as a published note. The image was a 1080px-wide PNG, uploaded once. | Authenticated API fixtures |
| Bukhari §1.1 → Bukhari 1 | Enter by info link, open Share, Back then Forward | Return to the section and reenter detail. Closing Share restores the triggering control and scrolling. | Both routes remained usable. At 390px an outside click dismissed the dialog, restored keyboard focus and allowed the page to scroll. | Pass |
| Bukhari §1.1 | Native and clipboard file export, book Print | Native Share receives the report link or the image file. Book Print opens the range dialog. | The native and clipboard APIs received the same 410,148-byte PNG. The range dialog offered sections or chapters and their bounds. | Browser capability fixture |
| Muslim 1757c image at 390px | Long bilingual card | Scroll the complete preview without sideways scrolling or losing the attribution. | The card's container had zero horizontal overflow and its site credit came into view at the bottom. | Pass |
| Khattab on Baqarah 2:255 | Replace the English body in Edit mode | The body is editable and the translator credit remains attached to the source. | The credit had no editable ancestor. Copied text retained both the edited body and Khattab credit. | Pass |
| Bukhari 1 Post | Rich editor module starts slowly or fails | Edit the first available textbox and keep the first keystrokes. | Delayed module loading in fresh Chrome contexts. Both the rich editor and the Markdown fallback retained the first edit. | Browser dependency fixture |
| Bukhari 1 Post | Source preview and account profile arrive slowly | Open the draft immediately using the local excerpt. The draft stays editable before remote metadata arrives. | Held both requests, entered a caption, then resolved the requests. The composer showed the enriched title and author and kept the edited caption. A separate guest browser check preserved the reader while the source request was pending. | Fixture |
| Jalalayn §23, Baqarah 2:254–260 | Print from Share | The range defaults select the active section. | Copied Arabic and English commentary. Print contained all seven ayat in order, the corresponding commentary and a fixture footnote. | Pass with fixture footnote |
| Easy Tajwid, chapters 114–113 | Print the first two chapters of a reverse-ordered book | Retain the work's reading order. | Both range controls and the printed chapters followed 114, then 113. | Pass |
| Mushaf page 42 | Print from a word dialog | Print the active leaf and release the Share overlay. | The print surface identified page 42, matched the on-screen word count and excluded overlays. Focus returned to Share in the word dialog. | Pass |

The Chrome capability fixtures inspect the actual file and payload supplied to the browser. Physical share sheets, printer hardware and publication to a real Community account were outside the local verification. The pending and published post responses and the translation-service failure were simulated locally.
