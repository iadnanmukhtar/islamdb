// Each notebook owns its copy. A stable key also survives migration to Drive.
export const notebookSampler = {
  source_key: "general:23ad5239-090b-4df6-ae17-147151a55477",
  source_title: "General note",
  source_url: "/notebook",
  title: "Notebook Sampler",
  markdown: `# A guide to formatting your notes

Use this sampler to see how a format looks before using it in your own note. Open **Edit Markdown** to see the characters behind an example. Choose **Preview note** to see the finished page.

On a blank line, type \`/\` to browse commands. Try \`/q patience\`, \`/h intentions\` or \`/note\` followed by a title. Type \`/help footnotes\` and press Enter to search Help without leaving your note.

## Shape the page

Start a heading with \`#\` and a space. Add another \`#\` for each level below it. The title above is level one, and “Shape the page” is level two. The four headings below show how the remaining levels fit together.

### Reading collection
#### al-Fātiḥah
##### Vocabulary
###### A word in context

Put a blank line between paragraphs. Within a paragraph, a single return starts a new line, as in this short catalogue entry.

Collection of readings
Arabic and English

You can also underline a title with equals signs or hyphens. The two headings below use that alternative spelling for levels one and two. A horizontal rule separates larger sections. On its own line, \`---\`, \`***\`, or \`___\` makes the same divider.

Formatting reference
====================

Contents
--------

Write \`@[toc]\` on a line of its own to build this contents list from your headings. To link directly to a section, give its heading a name such as \`{#text-styles}\` and use that name in a link: [jump to text styles](#text-styles).

@[toc]

---

## Give words emphasis {#text-styles}

| To show | Write | Result |
| :--- | :--- | :--- |
| A key term | \`**translation**\` | **translation** |
| Ordinary italics | \`_al-Fātiḥah_\` | _al-Fātiḥah_ |
| The Notebook’s prophetic speech style | \`*speech*\` | *speech* |
| A revision | \`~~earlier~~ revised\` | ~~earlier~~ revised |
| A highlight | \`==compare==\` | ==compare== |
| Two styles together | \`==**compare**==\` | ==**compare**== |
| English underline | \`__source__\` | __source__ |
| Arabic overline | \`__العَرَبِيَّةُ__\` | __العَرَبِيَّةُ__ |

The same emphasis works in Arabic: **عَرَبِيّ** · _عَرَبِيّ_ · ==عَرَبِيّ==. For small characters below or above the line, write \`H~2~O\` for H~2~O or \`x^2^\` for x^2^.

-# Start a line with \`-# \` for a quieter caption or source credit. بالعربية أيضًا.

Use named emoji such as \`:tent:\` (:tent:) or insert the character directly (⛺). Common text entities work too: \`&copy;\` gives &copy;, \`&amp;\` gives &amp;, and \`&lt;\` gives &lt;.

## Set quotations apart

Begin each quoted line with \`>\`. A second \`>\` nests a quotation. Headings and lists work inside a quotation too.

> ### From the reading journal
> The margin contains a short reminder:
> > Check the wording against the printed edition.
>
> - First printing
>   - Translator’s introduction

For a titled callout, start the quotation with \`[!NOTE]\` or \`[!TIP]\`, followed by your title. Put the body on the next quoted line.

> [!NOTE] Edition detail
> Page numbers in this example refer to the print edition.

> [!TIP] Keep the caption with the quotation
> Add the source on the last quoted line so the two stay together.

Other callout labels are \`IMPORTANT\`, \`WARNING\`, \`CAUTION\`, \`DANGER\`, \`ERROR\`, and \`SUCCESS\`. A quoted paragraph containing \`{.callout}\` uses the default callout style.

## Arrange lists and tasks

Begin a bullet with \`-\`, \`*\`, or \`+\`. Indent a child item beneath its parent. Align a continuation with the text of the item it belongs to.

- Printed sources
  - Arabic edition
    - Translator’s introduction
  - Bilingual edition
- Manuscript notes
  kept with the same list item.

A numbered list can start partway through a sequence. Both \`3.\` and \`3)\` are valid markers. A bullet can sit inside a numbered item.

3. Compare the two editions.
4. Record the difference.
   - Include the page number.

Use \`- [ ]\` for an open task and \`- [x]\` for a completed one.

- [x] Identify the edition.
- [ ] Verify the page reference.

## Place Arabic beside English

Separate two passages with \`||\` on the same line. The Notebook places Arabic on the right and English on the left. A heading marker at the start applies to both columns.

### العِبَارَةُ || Phrase
رَبِّ الْعَالَمِينَ || Lord of all worlds
**العَرَبِيَّةُ** || **English**

-# An ayah end marker can include Arabic digits, as in ۝٢٥٥.

## Link to a passage, a page, or another note

For a link with your own label, write \`[al-Fātiḥah](/quran/1/1 "Open the surah")\`: [al-Fātiḥah](/quran/1/1 "Open the surah"). A plain address such as https://quran.islamunlocked.com also becomes a link. Angle brackets work for web addresses and email, for example <https://hadithunlocked.com> and <reader@example.org>.

When several links share a destination, define it once. These three forms use the same definition: [browse the collection][Library], [Library][], and [Library].

[Library]: /books "Browse the library"

Use double brackets for a note title, as in [[Reading list]]. To display different wording for the same title, write \`[[Reading list|my sources]]\`: [[Reading list|my sources]]. Substitute a title from your own notebook.

Scripture references such as bukhari:1 and quran:17:18-20 can stand on their own. For an embedded citation, put an exclamation mark before the brackets, as in \`![[quran:1:2]]\`:

![[quran:1:2]]

## Add footnotes and private annotations

Put a footnote marker immediately after the words it supports.[^1] Reuse the marker to refer back to the same note.[^1] Arabic numerals work too.[^٢] A named marker keeps its label,[^edition] and an inline footnote keeps a short aside beside its sentence in the editor.^[Write an inline footnote as \`^[Your aside.]\`.]

[^1]: Begin the definition with the same marker followed by a colon.

    Indent a second paragraph by four spaces to keep it inside the footnote.

[^٢]: مثال لحاشية بالعربية.

[^edition]: Place an edition or translator’s name here.

Enclose a private annotation in \`%%\` on each side. It stays in your own note and Markdown download. Shared and printed copies omit it.

%% Verify the spelling before sharing. %%

%%
For the next revision:
Check the page range in the index.
%%

## Compare entries in a table

Type \`/table\` to choose a size from the grid. Try \`/table 3x4\` to insert three columns and four rows, including the header.

Separate cells with vertical bars. In the separator row, \`:---\` aligns left, \`:---:\` centers, and \`---:\` aligns right. To show a vertical bar inside a cell, write \`\\|\`.

| Section | Language | Page |
| :--- | :---: | ---: |
| Introduction | English | 3 |
| النصّ \\| Translation | Both | 12 |

For a glossary, put the term on its own line and begin each definition with a colon.

Isnād
: The chain of transmission of a report.

Matn
: The text of the report.
: A glossary entry can have more than one definition.

## Show literal text, code, and diagrams

Wrap a short example in backticks: \`**word**\` displays the markers. Use double backticks when the example itself contains a backtick: \`\`a\`b\`\`. A backslash also lets you show punctuation literally, as in \\*asterisks\\*, \\#label, and \\|\\|.

For a longer example, put three backticks on a line above and below it. Add a language name after the opening fence for syntax highlighting.

\`\`\`json
{"section": "Introduction", "page": 3}
\`\`\`

Three tildes work as an alternative fence:

~~~text
[Link label](destination)
~~~

You can also indent a block by four spaces:

    **This line keeps its asterisks.**
    The indentation groups these lines together.

Use \`mermaid\` after the opening fence to turn a short description into a diagram. Here each arrow links one stage to the next.

\`\`\`mermaid
flowchart LR
  accTitle: From draft to publication
  A[Draft] --> B[Review]
  B --> C[Publish]
\`\`\`

## Include images, recordings, and files

Write an image like a link with an exclamation mark in front. Give it a description and, optionally, a title. Add a width after a bar in the description to size the image. The example below uses \`![Notebook icon|48](/icon192.png "Notebook")\`.

![Notebook icon|48](/icon192.png "Notebook")

To make the image a link, wrap it in another pair of brackets. This icon opens your notebook:

[![Open notebook|36](/icon192.png)](/notebook)

For width and height together, use a size such as \`96x64\` or \`30%x64px\`. For a recording, use an ordinary link to a supported YouTube, Vimeo, or video file URL. This [short sample video](https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4) shows the direct-file form.

For a Drive document, choose **Attach file** or drop the file into the editor to insert its thumbnail. The link uses this form with your own file ID: \`[Reading list.pdf](https://drive.google.com/file/d/FILE_ID/view#notebook-attachment)\`.

## Fine-tune the layout with HTML

Use an expandable detail when a long description would interrupt the text. Select the heading below to reveal the example.

<details><summary>Edition details</summary>Second printing. The glossary begins after the introduction.</details>

Use \`dir="rtl"\` or \`dir="ltr"\` to set a paragraph’s direction explicitly. A \`<br>\` starts a new line inside an HTML paragraph.

<p dir="rtl">النصّ العربي<br>ترجمة إنجليزية في الفقرة التالية</p>

<p dir="ltr">English translation<br>Second line of the same paragraph</p>

<center>A centered caption</center>

A styled span can change color, background, weight, size, emphasis, or decoration. Paragraph styles can change alignment.

<p style="text-align: center"><span style="color: #23543e; background-color: #e5f2e9; font-weight: bold; font-style: italic; font-size: 1.1em; text-decoration: underline">Reviewed against the print edition</span></p>

Inline HTML can mark <u>underlining</u>, <i>italics</i>, <mark>highlighting</mark>, H<sub>2</sub>O, or x<sup>2</sup>. It can also identify an abbreviation (<abbr title="manuscript">MS</abbr>), a key (<kbd>Enter</kbd>), a work (<cite>Reading Journal</cite>), or a pronunciation (<ruby>字<rt>zì</rt></ruby>).

For a table with shared headings, use \`colspan\` across columns and \`rowspan\` down rows. Here the volume applies to both page entries.

<table><tr><th colspan="2">Printed edition</th></tr><tr><td rowspan="2">Volume I</td><td>Introduction · p. 3</td></tr><tr><td>Glossary · p. 12</td></tr></table>

For an image with exact dimensions, use an HTML image with \`width\`, \`height\`, and an \`alt\` description:

<img src="/icon192.png" width="36" height="36" alt="Notebook icon">

[Return to text styles](#text-styles)`,
};
