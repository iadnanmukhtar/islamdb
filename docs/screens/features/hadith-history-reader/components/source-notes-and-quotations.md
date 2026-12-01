# Source notes, virtual notes and historical quotations

In a virtual collection, the footnote supplied by the original narration and a note supplied by the author of the virtual collection belong to different records. When both are present, the source footnote follows the body and the author note follows the footnote. Each language displays only the notes attached to that membership in that language. The displayed virtual reference and its detail action still identify the report in the current collection.

- [Riyad’s opening chapter](http://127.0.0.1:3006/riyad/0.01) includes separate bilingual author notes on numbers 3 and 10. Number 3 is the membership for Muslim 1864. Its adjacent reports have no author note.
- [Riyad’s second chapter](http://127.0.0.1:3006/riyad/0.02) includes both a source footnote and an author note on number 20.
- [Riyad 1004a in its section](http://127.0.0.1:3006/riyad/8/2#1004a) has an Arabic-only author note.
- [Bukhari §1.3](http://127.0.0.1:3006/bukhari/1/3) includes a plain textual footnote on number 4 and a neighboring passage without it.

Historical passages retain the language of each quotation inside a narrative column. In [YQ Sirah §1.1](http://127.0.0.1:3006/yqsirah/1/1), the two Arabic quotations run right to left and their English translations run left to right. Both members of each pair retain the citation supplied in the source. Authored separators stay out of the visible text. In [§1.5, number 6](http://127.0.0.1:3006/yqsirah/1/5#6), a paired hadith quotation retains its speech emphasis and Ahmad citation without requiring a footnote.

Hover or focus a numbered marker to preview its note. Escape dismisses the preview. Follow the marker for the full footnote or its backlink to return to the passage. Each target belongs to one passage and language, so adjacent records can use the same footnote numbers. A plain note without numbered definitions remains separate from the body.

## Functional acceptance

Functional QA accepted build `BWPc2mv9`. Four [targeted browser regressions](../../../../../client/tests/section-reader-parity.spec.ts) and the [existing footnote regression](../../../../../client/tests/study.spec.ts) passed. Checks at 390px and 1440px also followed the Riyad virtual detail link and returned to the selected note. Riyad 20 preserved both kinds of notes in order, and Riyad 1004a preserved its Arabic note without creating an English counterpart.

The four YQ Sirah 1 blockquotes matched the live passage’s source text, direction and linked ayah destinations. The two source comment separators remained invisible. Each of the nine numbered references had a distinct target and a return link. Direct entry, hover, keyboard focus, Escape and navigation between historical and current fragment spellings worked. On YQ Sirah 6 the Arabic Prophetic wording and English translation had separate directions, and the source’s private draft block remained hidden. A controlled Sirah response exercised the standalone textual endnote because all populated Sirah footnote fields in the visible local corpus use definitions.

A read-only comparison rendered the local text of all 1,033 YQ Sirah passages through both the history reader’s Markdown rules and HadithDB’s reference formatter. The 2,373 quotations matched in order, direction, text after whitespace normalization, and citation destinations. The number of inline footnote markers matched per passage, totaling 1,870. The browser checks above separately exercised how those elements appear and respond.

In [YQ Sirah 10](http://127.0.0.1:3006/yqsirah/1/5#10), both Arabic and English citations of al-Shamāʾil 238 use the reader’s underlined link blue (`#185d96`). Functional QA accepted stylesheet `client-CD1GTY3m.css` on build `qV8IF89z`. Keyboard focus showed a 2px outline on both citations, and Enter opened the [cited report](https://hadithunlocked.com/shamail:238) from both the 390px permalink and the 1440px section reader.
