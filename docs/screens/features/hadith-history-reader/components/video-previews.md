# Passage video previews

Each distinct video linked in the passage or its visible footnotes has a preview after the body and before the notes. The authored citation stays in place. Activating the preview opens the original destination in a separate tab, including any timestamp. Repeated links to one video share a preview within that passage. The next passage can have its own preview for that episode.

| Record | Source and reader behavior |
| --- | --- |
| [YQ Sirah §1.1](http://127.0.0.1:3006/yqsirah/1/1) and [numbered permalink](http://127.0.0.1:3006/yqsirah:1) | Episode 1 retains the source title, YouTube thumbnail and link above nine footnotes. Follow the preview, close its tab, then follow a footnote and return with Back. |
| [YQ Sirah §9.2](http://127.0.0.1:3006/yqsirah/9/2) | Passage 73 includes the second video from footnote 2 with the 185-second timestamp. Passage 74 links two videos in its body. Passage 75 links one. |
| [YQ Sirah 1033](http://127.0.0.1:3006/yqsirah:1033) | The closing passage has no video. |
| Mixed-provider fixture | YouTube, Vimeo and a directly linked MP4 retain their destinations. The YouTube preview preserves the author's description and first timestamp. An ordinary article link and a URL displayed as code do not produce previews. |

The live reader includes the episode preview on both opening routes and preserves the clickable timestamped footnote on passage 73. The owner requested a preview there as well. [Live opening section](https://hadithunlocked.com/yqsirah/1/1) · [Live passage 73](https://hadithunlocked.com/yqsirah:73)

Local Chrome checks use pointer activation at 390px and keyboard activation at 1440px. Both verify the exact popup URL and the original reader’s location after closing it. The remote watch destination is intercepted in the browser regression. Separate browser observations confirmed that the real 480-pixel YouTube thumbnail loaded at both widths on the local and reference sites. Video playback runs on the provider's site.

Functional QA accepted build `1RQ9nB43`. All twelve [section reader tests](../../../../../client/tests/section-reader-parity.spec.ts) passed, including four video-preview cases. The keyboard footnote test also passed three consecutive repetitions. Passage 73’s footnote URL remained independently clickable, and the separate preview for passage 351 retained its 2,831-second start time.

Across all 1,033 local YQ Sirah passages, 1,022 contained at least one linked video and 11 contained none. The read-only renderer audit found 1,027 previews. Passages 73, 74, 351, 531 and 882 each displayed two. The destinations and order matched the visible video links including passage 73’s footnote.
