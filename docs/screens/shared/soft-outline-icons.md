# Soft Outline interface icons

The same icon artwork appears in site navigation, passage actions, library controls, and Community. The action or link owns the accessible name, record identity and outcome. A saved bookmark, liked passage, followed contributor, or active email subscription uses a filled glyph. A disclosure changes direction when its content opens. Opening a full Sharḥ explanation uses the shared full-screen icon and opens the commentary reader.

Functional QA accepted the icon behavior on the local reader serving `client-D2uqa3j7.css` and `ux-foundations.css` with SHA-256 prefix `74a799022c23`. Chrome decoded the masks for all 93 named classes with application JavaScript disabled. Each produced visible pixels. The classes use 90 distinct assets, including shared names for equivalent actions. A separate browser survey found valid masks on 1,479 icon instances across 27 direct URLs. The survey included the Quran and Hadith libraries, book contents, numbered and section readers, Sharḥ, the Mushaf, Community, the blog, Mudhakkir help, account, settings, bookmarks, notebook, MCP and About. Dynamic reminder data can change the instance count.

| Example URL or record | Condition | Expected behavior | Observed on the reviewed build | Result |
| --- | --- | --- | --- | --- |
| [Bukhari 1](http://127.0.0.1:3006/bukhari:1), first numbered Sharḥ preview | 390px and 1440px, guest | Inline expansion changes the disclosure, and the full explanation link opens that commentator’s work | Keyboard activation expanded the preview, collapse restored it, and the full link opened `/sharh/arbain-ibndaqiq/bukhari:1`. Back returned to Bukhari 1. | Pass |
| [Fatḥ al-Bārī contents](http://127.0.0.1:3006/sharh/bukhari-ibnhajar), from the book shelf | One chapter with one linked section at both widths | Open and close the chapter independently of its destination, filter to no matches, then clear | The disclosure changed state in both directions and the section retained its numbered commentary link. Clearing restored the chapter. | Local outline fixture passed. The existing outline endpoint returned HTTP 503 before and after the icon change. |
| [Contributor profile](http://127.0.0.1:3006/community/@hadithunlocked) | Signed-in local profile and relationship fixture at both widths | Following and email updates maintain distinct states across reload | Follow, enable email, reload, disable email and unfollow produced the four expected relationship updates. | Fixture passed |
| [Hadith](http://127.0.0.1:3006/) and [Quran](http://127.0.0.1:3006/quran) shelves | Cover drag in progress | Nearest cover responds during the drag on both shelves | Both mid-gesture regressions passed. | Pass |
| [Quran](http://127.0.0.1:3006/quran) and [Mushaf](http://127.0.0.1:3006/quran/page/42) | Menu, search, Quran navigator, Back and mode-specific destinations | Navigation retains the selected edition and releases scrolling when leaving overlays | Drawer destinations and Back regressions passed for all three overlays. | Pass |
| [Bukhari contents](http://127.0.0.1:3006/bukhari), [History 1](http://127.0.0.1:3006/history:1), [Bukhari 1](http://127.0.0.1:3006/bukhari:1) and [Ibn Rajab 11](http://127.0.0.1:3006/ibnrajab50:11) | Keyboard disclosure, saved passage, commentary bookmark, virtual report note | Actions keep their record identities and prior behavior | Keyboard book details, persisted History bookmark, Sharḥ bookmark/note/reflection, and virtual detail source note all passed. | Pass, with local signed-in fixtures |
| [Fatḥ al-Bārī on Bukhari 1](http://127.0.0.1:3006/sharh/bukhari-ibnhajar/bukhari:1) | Native commentary picker at 390px and 1440px | The active commentator shows a checkmark. The picker opens by keyboard, changes caret direction and preserves the numbered report when selecting another commentary. | Space opened the list, the selected option used the shared check mask, Escape retained focus, and choosing al-ʿAynī opened his commentary on Bukhari 1. | Pass |
| [Bukhari 1](http://127.0.0.1:3006/bukhari:1) | Signed-in state on a phone | Saved and liked states survive reload, and changing a reflection vote fills the newly selected direction | Bookmark and Like toggled into their filled states, stayed filled after reloading and reading the saved status, and switching an upvote to a downvote restored the upvote outline. | Fixture passed |
| [MCP overview](http://127.0.0.1:3006/mcp-server) | Static HTML accordion and tool listing | The connection instructions open for the selected platform | Codex connection instructions and schema checks passed. | Pass |

The ten focused Playwright regressions were drawn from [book browsing](../../../client/tests/book-browsing.spec.ts), [permalinks](../../../client/tests/book-reader-parity.spec.ts), [Hadith home](../../../client/tests/hadith-home.spec.ts), [Quran and shell](../../../client/tests/parity.spec.ts) and [reader actions](../../../client/tests/study.spec.ts). Signed-in verification used local response fixtures. The appearance reference for this change is the owner’s [selected Soft Outline study](../../design-system/explorations/item-actions/icon-studies.html).


## Full-screen icon revision

Functional QA accepted `client-BI2QKuRk.css` at 390px and 1440px. The Hadith detail link and the Mushaf button both rendered the rounded square with two outward diagonal arrows, with JavaScript disabled and again after hydration. Both masks matched the geometry of the [shared SVG](../../../client/src/shared/icons/arrows-fullscreen.svg).

| Example | Action | Confirmed outcome |
| --- | --- | --- |
| [Bukhari 1](http://127.0.0.1:3006/bukhari:1) | Open and collapse the first Sharḥ preview, then use “Read full explanation” | The inline English disclosure changed state in place. The full-screen link opened [Ibn Daqīq’s explanation of Bukhari 1](http://127.0.0.1:3006/sharh/arbain-ibndaqiq/bukhari:1). Back returned to Bukhari 1. |
| [Mushaf page 42](http://127.0.0.1:3006/quran/page/42) | Open full-screen book, advance one spread, then close | The dialog opened pages 41 and 42, advanced to 43 and 44, then closed on page 42. |

## Full-screen link beside the Sharḥ title

On build `client-CcxDlrWo.css`, the full-screen icon immediately precedes the explanation title on the same line. The linked icon and the available English and Arabic titles open the same explanation. An entry without a destination displays its title without a full-screen link. An Arabic-only title appears once.

Functional QA accepted the placement at 390px and 1440px. On [Mishkat 1](http://127.0.0.1:3006/mishkat:1), [Ibn Majah 4166](http://127.0.0.1:3006/ibnmajah:4166) and [Bukhari §10.54](http://127.0.0.1:3006/bukhari/10/54), the glyph and the title’s first line overlapped vertically. The horizontal gap measured 5px on phone and 8.09px on desktop. Enter opened the first commentary from each source, including Mishkat’s linked Bukhari 6689 and Ibn Hajar’s heading explanation 3272. Back returned to the originating record.

On [Bukhari 1](http://127.0.0.1:3006/bukhari:1), all seven visible commentary titles, their language links, and their icon destinations matched the record data. Expanding and collapsing one preview left its sibling alone. A local homepage reminder fixture verified the missing-destination and Arabic-only cases.

## Item action rows without an overline

Functional QA accepted `client-BRw4Qtuv.css` and `reader-CCxaKASZ.js`. At 390px and 1440px Chrome measured a zero-width top border on item actions on the Hadith homepage, in the Bukhari contents reminder and numbered report, in Bukhari §10.54 and Ibn Hisham §1.1, and in full Sharḥ and Jalalayn Tafsir passages. The nested Sharḥ preview action footer on Bukhari 1 also had a zero-width top border on both its container and its toolbar. The share dialog’s social destinations opened without an overline. A local Community profile fixture covered Follow and email actions, and a signed-in reflection fixture covered voting.

The guest report’s Like action still prompted for sign-in and Share opened the correct dialog. Three [share regressions](../../../client/tests/share-dialog.spec.ts) passed for virtual Hadith social destinations, distinct ayah and passage links, and Tafsir commentary sharing.
