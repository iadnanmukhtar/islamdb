# Passage context and explanation

The context identifies the hadith book, chapter and section in English and Arabic. Each breadcrumb points back into the commentary’s contents for the correct source. The heading titles and desktop rail give access to the hadith book itself. A chapter or section with an introduction has a disclosure. A numbered passage adds a compact narration disclosure with an Arabic preview. Opening it displays the report with its chain, English and Arabic text, source and actions.

Entries follow the source order. Bilingual commentary uses the [shared language controls](../../../shared/language-columns.md). A single language uses the full available reading area. Guest note actions open sign-in feedback and the item’s Share control opens the [shared Share interface](../../../shared/share-dialog.md). The owner’s design decision for this placement is pending.

| State | 390 px | 1440 px |
| --- | --- | --- |
| Mukhtar, Riyad heading §0.1 | [Phone](../evidence/390-heading.webp) | [Desktop](../evidence/1440-heading.webp) |
| Fatḥ al-Bārī, expanded Bukhari 1 | [Phone](../evidence/390-source.webp) | [Desktop](../evidence/1440-source.webp) |
| Live references | [Heading](../evidence/reference-390-heading.webp) · [Narration](../evidence/reference-390-source.webp) | |

## Bukhari 1 comparison after owner review

Fresh Chrome visits to the identical record on Hadith Unlocked and IslamDB exposed differences in the first screen, the unfolded narration and its navigation. On the earlier 1440px local build, the picker followed an extra Next link and the English commentary opening began at y=909. Production put the picker first and the opening at y=695. On the 390px phone, Arabic commentary paragraphs measured 28.33px with 48.17px line height locally and 17.5px with 31.5px line height in production. The local expanded source also omitted Bukhari’s inline “Agreed Upon” grade on this record. The earlier contents audit covered ordinals, titles and destinations.

| View | Production | Earlier local build |
| --- | --- | --- |
| Bukhari 1, 390 × 900 | [Reference](../evidence/bukhari-live-390.webp) | [Before correction](../evidence/bukhari-before-390.webp) |
| Bukhari 1, 1440 × 900 | [Reference](../evidence/bukhari-live-1440.webp) | [Before correction](../evidence/bukhari-before-1440.webp) |

The owner specified the local Hadith book reader as the reference for chapter and section presentation. Use the shared book-heading and rail design across book browsing. The external Sharḥ detail page supplies the baseline for the explanation picker, source disclosure, commentary and neighboring passages. [Shared book headings and navigation rails](../../../shared/book-headings.md)

### Revised candidate

UX QA accepted the guest reader on `client-DaiM6fz3.js` with `client-yTkQAkyI.css` at 390px and 1440px. The chapter, section and breadcrumb computed type and colors matched the local Bukhari and Ibn Hisham book readers at each width. The desktop source headings occupied separate rows. The searchable picker retained its selected work and returned from ʿUmdat al-Qārī to Fatḥ al-Bārī at Bukhari 1. The introduction disclosed its actual bilingual content. The compact narration summary retained its Arabic label when expanded and showed the chain, text and bilingual grade “Agreed Upon (Bukhārī)” and “متفق عليه (البخاري)”.

The 390px Arabic commentary paragraphs measured 17.5px with 31.5px line height, matching the live record. Both renderings supplied the same English and Arabic commentary text lengths and the same citation destinations on Bukhari 1. Hiding English kept Arabic visible. The note control gave guest sign-in feedback. The dock offered Next at the first passage, and the last al-Durar passage offered Previous. Scrolling from Bukhari 1 into Bukhari 2 and back updated the address in both directions. Both languages of Mukhtar’s sparse Heading §0.1 menu row opened the source destination `/riyad/0/1`. Its commentary breadcrumb returned to the expanded source-selected outline row.

| Candidate state | Phone | Desktop |
| --- | --- | --- |
| First screen with shared headings and compact source | [390px](../evidence/bukhari-reviewed-390.webp) | [1440px](../evidence/bukhari-reviewed-1440.webp) |
| Open referenced narration | [390px](../evidence/bukhari-reviewed-390-source.webp) | [1440px](../evidence/bukhari-reviewed-1440-source.webp) |

The record-specific review used guest Chrome sessions. Signed-in mutations, physical-device input and assistive technology remain outside its evidence. The owner’s decision on the revised placement is pending.
