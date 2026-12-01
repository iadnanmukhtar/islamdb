# Passage video previews

After the last paragraph, present the distinct videos linked in that passage or its visible footnotes. Keep their original source links in the text and preserve timestamps when a reader opens a preview. A single video can appear in several passages. Each passage owns its list, and a repeated link within that passage produces one preview.

The full card is one keyboard-focusable link. A 16:9 thumbnail sits beside the source title, optional description and muted provider label. The title wraps on a phone. Let the video image occupy 38% of the reading width on small phones and 28% on desktop. Play tiles identify Vimeo and direct video files when there is no thumbnail. The note separator and numbered footnotes follow the cards.

| Case | Reader journey |
| --- | --- |
| [YQ Sirah 1](http://127.0.0.1:3006/yqsirah/1/1) | Follow the Episode 1 card from the section or its [numbered reference](http://127.0.0.1:3006/yqsirah:1). Closing the video tab leaves the passage and its nine footnotes available. |
| [YQ Sirah 73](http://127.0.0.1:3006/yqsirah/9/2#73) | The first card links to Episode 10. The second keeps the timestamp of 185 seconds from the footnote. The next passage has its own pair of previews. |
| [YQ Sirah 351](http://127.0.0.1:3006/yqsirah/22/21#351) | Two distinct links produce two corresponding thumbnails, including a video beginning at 2,831 seconds. |
| [YQ Sirah 1033](http://127.0.0.1:3006/yqsirah:1033) | A passage without a video proceeds directly to its other content. |

UX compared the opening episode with the [live section](https://hadithunlocked.com/yqsirah/1/1). Each real YouTube image in the reviewed multiple-video passages decoded at 480px natural width. A local fixture exercised a long Vimeo title, a direct video file, a timestamped YouTube link, a duplicate and an ordinary link. An intercepted destination page verified each resulting new-tab URL without playing an external video.

UX QA accepted reader `1RQ9nB43` with stylesheet `client-BjeXQKPv.css` at 390px and 1440px. On both the section route and the numbered permalink, the opening card matched the live layout at 340 × 73px on phone and 853 × 134px on desktop. The source title used 15px type at both widths. Keyboard focus, separate-tab activation, loaded images, note links and the zero-, one- and multiple-video cases passed. Owner design approval is pending.

| State | Phone | Desktop |
| --- | --- | --- |
| Opening episode | [390px](../evidence/video-episode-one-390.webp) | [1440px](../evidence/video-episode-one-1440.webp) |
| Two videos, including a footnote citation | [390px](../evidence/video-passage-73-390.webp) | [1440px](../evidence/video-passage-73-1440.webp) |
| YouTube, Vimeo and direct video fixture | [390px](../evidence/video-play-tiles-390.webp) | [1440px](../evidence/video-play-tiles-1440.webp) |
