export interface FormatExample {
  name: string;
  source: string;
  hint?: string;
  video?: boolean;
}
export interface FormatTopic {
  name: string;
  icon: string;
  examples: FormatExample[];
}

export const formatTopics: FormatTopic[] = [
  {name:"Text styles", icon:"type-bold", examples:[
    {name:"Bold, italic and prophetic speech", source:"**Key term** · _Book title_ · *Prophetic speech*"},
    {name:"Highlight and combine styles", source:"==Passage== and ==**key passage**=="},
    {name:"Underline and Arabic overline", source:"__English__ · __النَّصُّ العَرَبِيُّ__", hint:"The same markers underline English and place a line above Arabic letters. You can also use <u>…</u>."},
    {name:"Strikethrough", source:"~~Earlier wording~~ Revised wording"},
    {name:"Subtext", source:"-# Translated from the Arabic", hint:"Start the line with a hyphen, a hash and a space."},
    {name:"Subscript and superscript", source:"H~2~O · x^2^"},
    {name:"Emoji and entities", source:":tent: · :joy: · &copy; · &amp; · &lt;"}
  ]},
  {name:"Headings & structure", icon:"list-ul", examples:[
    {name:"Six heading levels", source:"# Chapter\n## Section\n### Topic\n#### Subtopic\n##### Detail\n###### Note"},
    {name:"Underlined headings", source:"Chapter\n=======\n\nSection\n-------",hint:"An equals underline gives level one. A hyphen underline gives level two."},
    {name:"Heading anchors and contents", source:"@[toc]\n\n## Reading list {#reading}\n\n[Return to reading list](#reading)"},
    {name:"Paragraphs and line breaks", source:"First line\nNext line\n\nNew paragraph",hint:"Leave two blank lines between blocks for extra space."},
    {name:"Divider", source:"Above\n\n---\n\nBelow",hint:"Three asterisks (***) or underscores (___) on a separate line also make a divider."},
    {name:"Private text", source:"%% Check this date %%\n\n%%\nDraft translation.\nVerify the source.\n%%",hint:"These annotations appear in your own note and downloaded Markdown. Sharing and printing omit them."}
  ]},
  {name:"Lists & quotations", icon:"quote", examples:[
    {name:"Bullets and nested lists", source:"- Sources\n  - Primary texts\n  - Commentaries\n- Further reading",hint:"Asterisks (*) and plus signs (+) also start bullets. Indent a child bullet or continuation by two spaces. Tab inserts spaces; Shift+Tab outdents. Press Escape then Tab to leave the editor."},
    {name:"Numbered and mixed lists", source:"3. Read the passage\n4. Compare translations\n   - Record differences",hint:"The first number sets the starting value. Align children under the parent text: three spaces after 1. and four after 10. The same rule applies to 1) and 10)."},
    {name:"Tasks", source:"- [x] Read the chapter\n- [ ] Review the notes"},
    {name:"Quotations and quoted headings", source:"> ## Commentary\n> A passage under discussion.\n>\n> > A quotation within it.\n>\n> - Supporting point",hint:"A heading inside a quotation changes its size and stays outside the note outline."},
    {name:"Callouts", source:"> [!NOTE] Source detail\n> Compare the two editions.\n\n> [!TIP] Reading tip\n> Start with the shorter account.",hint:"Other callout types include IMPORTANT, WARNING, CAUTION, DANGER, ERROR and SUCCESS. The {.callout} marker also styles a quotation."}
  ]},
  {name:"Arabic & parallel text", icon:"text-center", examples:[
    {name:"Bilingual columns", source:"النَّصُّ العَرَبِيُّ || English translation\n## الفَصْل || Chapter",hint:"Separate the two texts with two pipes. English appears on the left and Arabic on the right in either source order. A heading at the start of the line sets the level for both."},
    {name:"Arabic emphasis and ayah markers", source:"**عَرَبِيّ** · _عَرَبِيّ_ · ==عَرَبِيّ== · ۝٢٥٥"},
    {name:"Explicit direction and centering", source:'<p dir="rtl">نَصٌّ عَرَبِيٌّ</p>\n\n<center>Translation</center>',hint:'Use dir="ltr" for a left-to-right block.'}
  ]},
  {name:"Links & footnotes", icon:"link-45deg", examples:[
    {name:"Links and autolinks", source:'[My Notebook](/notebook "Open notebook")\n<https://example.org> · <reader@example.org>',hint:"Plain web addresses also become links. Put a URL in backticks to display it literally."},
    {name:"Reusable reference links", source:'[Read the source][edition] · [edition][] · [edition]\n\n[edition]: https://example.org "Edition"'},
    {name:"Internal note links", source:"[[Reading list]] · [[Reading list|My sources]]",hint:"Type two opening brackets and part of a note title to see matching notes."},
    {name:"Scripture references", source:"bukhari:1\n\nquran:17:18-20",hint:"In a note, use the expand icon or press Enter after a reference on its own line to insert the Arabic, translation and citation. Use ![[quran:1:1]] for an embedded citation."},
    {name:"Named and repeated footnotes", source:"A reading[^edition] and its variant[^edition].\n\n[^edition]: Compare both editions.\n\n    A second paragraph.",hint:"Type definitions anywhere. Preview and print collect them below the text. Named labels stay as written. The live Markdown editor tidies numeric labels when you leave editing or save. Arabic digits such as [^١] also work."},
    {name:"Inline footnotes", source:"Another reading.^[A short explanation.]"}
  ]},
  {name:"Tables & code", icon:"list-ol", examples:[
    {name:"Table alignment", source:"| Source | Volume | Page |\n| :--- | :---: | ---: |\n| Edition A | II | 42 |\n| Edition B | III | 108 |",hint:"Place colons on the left, both sides or right of a separator. Escape a literal pipe in a cell with a backslash."},
    {name:"Definition lists", source:"Isnād\n: A chain of transmission.\n\nMatn\n: The text of a report."},
    {name:"Inline Arabic", source:"The word `أَعُوذُ` means “I seek refuge.”", hint:"Wrap Arabic in backticks to use the standard Arabic font within a sentence."},
    {name:"Inline code and escapes", source:"`literal text` · ``a`b`` · \\*asterisks\\* · \\|\\|"},
    {name:"Fenced and indented code", source:'```json\n{"volume": 2, "page": 42}\n```',hint:"Use matching backtick or tilde fences. Add a language for highlighting, or start a new paragraph and indent each line by four spaces (two Tab presses) for plain code."}
  ]},
  {name:"Mermaid diagrams", icon:"diagram-3", examples:[
    {name:"Reading workflow", source:'~~~mermaid\nflowchart LR\n  accTitle: Reading workflow\n  A[Read] --> B[Compare sources]\n  B --> C[Write a note]\n~~~',hint:"Label a fenced code block mermaid. Each arrow connects two steps. Select the diagram in the live editor to edit its source."}
  ]},
  {name:"Images & files", icon:"image", examples:[
    {name:"Images and optional titles", source:'![Notebook icon|48](/icon192.png "Notebook")',hint:"Write the description between brackets. The optional size follows a pipe."},
    {name:"Image width and height", source:'![Notebook icon|30%x64px](/icon192.png)',hint:"A bare number means pixels. Width can be pixels or a percentage of the note width. Height can be pixels or a percentage of the viewport height."},
    {name:"Linked images", source:"[![Notebook icon|36](/icon192.png)](/notebook)"},
    {name:"Video links", source:"[Lecture recording](https://example.org/lecture.mp4)", video:true, hint:"Supported YouTube, Vimeo and direct video links appear as video cards in the saved preview."},
    {name:"Drive file thumbnails", source:"[Reading list.pdf](https://drive.google.com/file/d/FILE_ID/view#notebook-attachment)",hint:"Use Attach file or Upload image, paste an image, or drop files into the live Markdown editor. The editor writes the Drive URL. Click the thumbnail to edit its Markdown. Removing the last saved reference moves the attachment to Drive Trash."}
  ]},
  {name:"HTML formatting", icon:"type-italic", examples:[
    {name:"Text and inline styles", source:'<span style="color:#236644; background-color:#e0f0df; font-weight:bold">Verified</span>',hint:"Supported styles include color, background-color, text-align, font-weight, font-style, text-decoration and font-size."},
    {name:"Semantic text", source:'<abbr title="Manuscript">MS</abbr> · <kbd>Enter</kbd> · <cite>Edition A</cite> · <ruby>字<rt>zì</rt></ruby>',hint:"HTML also supports bold, italics, underline, highlight, subscript and superscript."},
    {name:"Expandable details", source:"<details><summary>Edition details</summary>Second printing, volume II.</details>"},
    {name:"Merged table cells", source:'<table><tr><th colspan="2">Edition A</th></tr><tr><td rowspan="2">II</td><td>42</td></tr><tr><td>43</td></tr></table>'},
    {name:"Sized images and manual breaks", source:'<img src="/icon192.png" width="36" height="36" alt="Notebook"><br>Notebook icon',hint:"Separate HTML blocks with blank lines. Use fenced code to display the markup itself."}
  ]}
];
