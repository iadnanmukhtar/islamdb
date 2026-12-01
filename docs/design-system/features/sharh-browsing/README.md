# Sharḥ contents and passage links

Use the shared book headings, navigation rails and floating book switcher for this placement. [Headings and rails](../../shared/book-headings.md) · [Commentary book switcher](../../shared/commentary-book-switcher.md)

Readers start in the Sharḥ catalog, choose a work, and browse the outline of the hadith collection it explains. A heading or numbered narration opens its full explanation. The reader can switch explanations for that reference, continue through the same work, or return to the selected chapter or section in the contents.

| Component | Representative local record |
| --- | --- |
| [Book contents and source selection](components/contents.md) | [Mukhtar’s two source collections](http://127.0.0.1:3006/sharh/mukhtar) |
| [Passage context and explanation](components/passage.md) | [Fatḥ al-Bārī on Bukhari 1](http://127.0.0.1:3006/sharh/bukhari-ibnhajar/bukhari:1) |
| [Work selection and passage browsing](components/navigation.md) | [Mukhtar’s heading on Riyad §0.1](http://127.0.0.1:3006/sharh/mukhtar/heading/3271) |

## UX verification

UX QA accepted the reopened Sharḥ detail and browsing review on `client-DaiM6fz3.js` with `client-yTkQAkyI.css` at 390px and 1440px. This review supersedes the earlier Bukhari 1 detail acceptance on `reader-6TizrepD`. UX QA also accepted the shared contents rows on the final build `client-8e4dWE7w.js` with `client-plotB4Md.css`, and retested the detail’s sparse heading navigation and bilingual grades on that build. [Expanded contents rows and screenshots](components/contents.md#shared-contents-rows). The owner selected the shared book heading and rail approach. The owner approved the floating commentary book switcher. The revised Sharḥ contents, passage context and adjacent-passage navigation await owner design approval. [Record-specific comparison and screenshots](components/passage.md#bukhari-1-comparison-after-owner-review)

Chrome was exercised at 390 × 900 and 1440 × 900 with keyboard and pointer input. Reference visits used Hadith Unlocked. Local verification used guest sessions and real commentary data, with controlled empty-outline responses for a work without any linked books and a selected source without linked passages. Signed-in account mutations, physical devices and screen-reader use are outside this evidence.

| Acceptance criterion | Reference and observed local outcome |
| --- | --- |
| Enter through the catalog and locate the right entry in the selected source outline | The catalog opened Mukhtar. Selecting Adab changed the read link and outline. Searching for “repaying” exposed one section in its chapter, an unrelated query exposed no rows, and clearing restored the outline. Back from the numbered explanation restored the selection, search and matching rows. Forward opened Adab 12 again. Empty fixtures showed “No linked books yet.” or “No linked commentary passages for this book.” as applicable and omitted the read action and table. |
| Preserve chapter, section, starting reference, order and full-screen destination | Compared the live table rows with the expanded local browser table, including stable row IDs, English and Arabic titles, starting references, outline numbers and destination URLs. All 4,048 rows matched after browser whitespace normalization. Fatḥ al-Bārī supplied 4,038 rows, Mukhtar supplied 2 Riyad and 7 Adab rows, and al-Durar supplied 1 Ahmad row. Ahmad’s C5.10 had no section toggle and opened Ahmad 3788. |
| Read the source report or heading with the expected context and controls | Bukhari 1 displayed the bilingual reference and Arabic preview, expanded to the full narration, and showed both breadcrumb languages. Each chapter and section offered its bookmark and note controls. Riyad §0.1 returned to its expanded contents row in view. The bilingual heading 1506 kept Arabic readable with English hidden. English-only heading 3271 showed its single column directly. Guest note feedback and Share opened on both. |
| Change work, move through the current work, and return without losing place | Fatḥ al-Bārī offered seven explanations at Bukhari 1. Switching to ʿUmdat al-Qārī kept the numbered reference and Back restored Fatḥ al-Bārī. Scrolling into Bukhari 2 updated the URL and scrolling back restored Bukhari 1. Mukhtar’s first heading led to Adab 1 and Previous returned to the heading. The final Ahmad passage offered only Previous. |
| Maintain the approved component hierarchy and responsive behavior | Compared the book heading and text/action colors against the Hadith contents, and the full narration, language eyes and item actions against the Hadith reader. Inspected context, picker, target outline row, English and Arabic passage, active rail and selected source at both widths. The desktop reader rail links to source-book sections. The Sharḥ breadcrumb links to the commentary outline. |
