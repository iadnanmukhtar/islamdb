# Arabic quotations and translations

Determine the direction of each quotation within the narrative. An Arabic quotation in an English passage uses Kitab, aligns right and carries a blue rule on its right. Its English translation aligns left with its rule on the left. The rule is 3px in #2c9be5, with one rem of space between the rule and its text. Keep the verse reference and its link at the end of each quotation. Apply Kitab to inline Arabic words and honorifics within English prose and note definitions.

UX QA accepted build `BWPc2mv9` at 390px and 1440px. [YQ Sirah’s opening passage](http://127.0.0.1:3006/yqsirah/1/1) has two pairs in source order, linking to al-Sharh 94:4 and al-Anbiya 21:107. All four rules and directions matched the live record. [YQ Sirah 6](http://127.0.0.1:3006/yqsirah/1/5#6) exercised a Hadith quotation with its translation and citation. Owner design approval for the overall quotation layout is pending.

[Phone](../evidence/yq-quote-390.webp) · [Desktop](../evidence/yq-quote-1440.webp)

## Citation links

The owner approved the Arabic and English citation links. For source citations in historical quotations, reuse the reader's dark blue `#185d96` and an underline for source links within Arabic and English quotations. On the measured passage background (`#fafaf9`), the link has a contrast ratio of 6.60:1. Keyboard focus adds a visible 2px outline. Keep the directional rules in the lighter blue used by the quotation itself.

UX QA accepted the citation treatment on `qV8IF89z` with stylesheet `client-CD1GTY3m.css`. At 390px and 1440px the Arabic الشمائل المحمدية ٢٣٨ and English al-Shamail 238 references appeared at the ends of their respective quotations and retained the same destination. Both the section link and numbered permalink displayed the requested record. The two Quran citation pairs in YQ Sirah 1 followed the same treatment. Functional QA confirmed both Shamail links opened report 238, “Joking,” and footnote links kept their muted color.

[Phone](../evidence/yq-10-citations-390.webp) · [Desktop](../evidence/yq-10-citations-1440.webp) · [Section entry](http://127.0.0.1:3006/yqsirah/1/5#10) · [Numbered passage](http://127.0.0.1:3006/yqsirah:10)
