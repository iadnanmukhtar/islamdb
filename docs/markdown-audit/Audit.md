# Notebook Markdown visual audit

[Open the saved sampler](http://localhost:3006/notebook?title=Notebook%20Markdown%20sampler) · [Markdown source](Notebook-Markdown-Sampler.md) · [Computed measurements](Measurements.csv)

Compared the live Markdown editor with the saved-note preview in Chrome at 390 × 900 and 1440 × 900. The notebook was expanded, text zoom was 100%, and the page used its light appearance. Both modes used the same Markdown, including Arabic and English. Measurements below use CSS pixels. The sampler was also saved and synced in the regular browser on port 3006.

## Sampler follow-up

The live Markdown editor and preview now render the six authored heading levels at 23.25, 20.4, 18.3, 16.8, 15.9, and 15 CSS pixels at 100% zoom. Browser regression coverage uses the sampler source at 390 and 1440 pixels and checks heading order, contents navigation, anchor labels, side-by-side columns, table alignment, definition lists, code highlighting, emoji, entities, inline footnotes and Arabic text. The screenshots and CSV below record the original audit.

## Shared editor review

The CodeMirror component, editing commands, gutter measurements, find/replace dialog and editor controls live in `client/src/features/markdown-editor/`. Notebook and publishing fields load the same component. Each caller supplies its own upload handler so its storage rules and size limit apply to pasted, dropped and selected files.

Marked supplies token source ranges for revealing delimiters under the caret. The Markdown preview renderer supplies sanitized HTML for formatted blocks. Wiki-link parsing is shared with the server, so aliases and citation destinations can be tested against the same input in both modes.

Long documents still incur a full tokenization on every text change. In a local desktop Chrome spot check, the median time from inserting a character to the next animation frame was about 17 ms in a 156-line bilingual note and 43 ms in a 1,000-line note (12 insertions each). Device and frame timing affect these numbers. A future incremental parser should be tested against edits that affect distant lines, especially fences, reference definitions and footnote numbering.

## Original findings

| Area | Edit | Preview | Effect |
|---|---|---|---|
| Heading hierarchy | H1–H6 measure 31, 23.4, 20.9, **27**, 22.5, 18 px on desktop. H1 is navy. | The same source levels measure 21.9, 18.6, 16.8, 15.6, 15, 15 px. Headings use note ink and a subtle underline. | H4 visually outranks H2 and H3 while editing. Parallel and Setext headings also change size. |
| Vertical spacing | Body text is 15 px with a 26.25 px line height. Blank source lines occupy editor rows. | Body text is 15 px with a 23.7 px line height and an 18 px paragraph bottom margin. | Full sample height is 5,436 vs. 4,294 px on desktop and 5,820 vs. 4,531 px on phone. This total also includes the different TOC and footnote layouts. |
| Parallel bilingual rows | Both cells stack vertically at the same horizontal position. | Cells sit side by side at both widths. | A translation changes position relative to its source on switching modes. |
| Tables | Center and right Markdown headers both compute to left alignment. | Both requested alignments are honored. | Numeric and bilingual columns give a different impression in edit mode. |
| Definition lists and code | Glossary term is regular 400 weight with plain text underneath. JSON displays as monospace without highlighted tokens. | Term is 700 weight with separate definition blocks. JSON has syntax-highlighted tokens. | The editor loses the glossary hierarchy and code coloring. |
| Contents, anchors, emoji and escapes | The contents marker, heading anchor suffix, named emoji and copyright entity appear as source in the formatted editor. | A TOC, linkable heading ID, emoji, and © are rendered. | These remain visible even with the caret outside the body. |
| Footnotes | Named definitions appear at their source position. Anonymous inline footnote syntax remains literal. | All referenced details collect below the note, including the anonymous footnote. | Named-definition placement follows the requested behavior. Anonymous references lack the formatted inline marker while editing. |
| Native HTML Arabic | The explicit RTL paragraph uses a 15 px text node. | The same phrase uses a 21.75 px Arabic span. | Plain Markdown Arabic matches across modes, but the HTML example gets smaller while editing. |
| Links and muted colors | The explicit link is #0d6efd. Footnote details use the note ink. | The link is #185d96. Footnote details use #5e6068. | The Quiet paper makes both link colors and preview footnote text hard to read. See measured contrast below. |
| Callouts and private text | NOTE and TIP have a transparent background and a 3 px leading border. The private block has ordinary body ink and a transparent background. | The same styling appears in preview. | Callouts resemble ordinary quotations. The sampled private block lacks the muted treatment described in notebook help. |

## Other formats checked

- Bold, green upright prophetic speech, neutral italics, strike, yellow highlight and combined emphasis retain their primary weight, style or color. Highlighted text uses #212529 on #fff3cd. Subtext is 12 px at 75% opacity in both modes. Subscript and superscript are 11.25 px.
- Plain Arabic emphasis uses 21.75 px Kitab in both modes. English underline and Arabic overline use different render mechanisms. A text-node comparison alone cannot verify individual vowel-mark or overline placement.
- The fixture covers dash, star, plus, nested and mixed lists, numbered starts, parenthesis numbering, continuation lines and checked/unchecked tasks. The editor uses checkbox glyphs and preview uses checkbox elements. Quotes, nested quotes and size-only quoted headings are included.
- Three divider spellings, inline code with embedded backticks, backtick and tilde fences, indented code, escaped punctuation, bare URLs, email autolinks, internal notes, citations, anchors, and the three reference-link forms are in the sampler.
- Image, titled image, linked image and explicitly sized HTML image examples exercise image layout. The default sample image is 192 px in both modes. HTML examples cover color, background, weight, italics, size, underline, centering, explicit direction, manual breaks, merged table cells, disclosure, keyboard text, abbreviation, citation and ruby. These checks concern rendering; link destinations and disclosure keyboard behavior were outside this audit.
- The paper had no horizontal overflow at either tested width. The caret was outside the body during the comparison so syntax reveal, whitespace markers and extra editing controls did not dominate the results.

## Contrast by paper

Each cell shows the measured foreground-to-paper contrast, **edit / preview**. The six palettes were sampled from the rendered dialog. Small text near 1:1 is especially hard to distinguish from the paper.

| Paper | Body | Prophetic speech | Link | Footnote body |
|---|---:|---:|---:|---:|
| Note | 8.02 / 8.02 | 5.08 / 5.08 | 4.22 / 6.47 | 8.02 / 5.88 |
| Paper | 11.77 / 11.77 | 4.80 / 4.80 | 3.99 / 6.11 | 11.77 / 5.56 |
| Calm | 9.71 / 9.71 | 4.15 / 4.15 | 3.45 / 5.29 | 9.71 / 4.81 |
| Focus | 16.18 / 16.18 | 5.31 / 5.31 | 4.42 / 6.77 | 16.18 / 6.15 |
| Sage | 11.11 / 11.11 | 4.59 / 4.59 | 3.81 / 5.84 | 11.11 / 5.31 |
| Quiet | 6.84 / 6.84 | 5.71 / 5.71 | 1.76 / 1.15 | 6.84 / 1.26 |

## Visual evidence

| Viewport | Edit | Preview |
|---|---|---|
| 390 px | [Phone editor](390-edit.png) | [Phone preview](390-preview.png) |
| 1440 px | [Desktop editor](1440-edit.png) | [Desktop preview](1440-preview.png) |

Screenshots show the opening viewport. The measurement pass scrolled the entire note so it included editor lines mounted only when near the viewport. Each CSV row describes the element containing the sample text and its nearest block. Coordinates are relative to the scrolling paper. A missing exact text match can also mean that formatting split the text among several nodes. Preview measurements used the notebook server renderer’s HTML in a local test fixture. This audit covers the live Markdown editor and rendered notebook preview; printing, OS dark mode, floating windows, offline fallback and other zoom levels were outside the measured scope.
