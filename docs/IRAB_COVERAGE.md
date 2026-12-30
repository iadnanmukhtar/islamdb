# Iʿrab coverage review

I compared all 59 flagged entries against the imported Arabic, the surrounding passages and the footnote definitions. An earlier review recovered 25 Safi entries. A further review identified 14 ayat covered by shared syntax. Assigning those passages is an editorial judgment about the scope of a clause or oath. Safi gives no individual word analysis for those 14 ayat. Eight more ayat now cite Safi at 2:1. Twelve syntax gaps remain.

## What moved

| Ayat | Evidence in Safi’s text |
| --- | --- |
| 13:15 | The analysis of يسجد resumes after two morphology entries for 13:14. |
| 20:23–24 | Numbered syntax entries follow a discussion of rhetoric for 20:22. |
| 25:65–71 | Syntax and morphology alternate under one الصرف heading. Parts of the analysis of 25:64 and 25:72 are also out of order. |
| 72:10–19 | Numbered syntax entries follow a discussion under الفوائد. The same import also contains a discussion of disclosing the unseen to chosen messengers. Its placement at 72:26–27 is an editorial inference from the wording. |
| 44:44 | The clause beginning in 44:43 continues with طعام الأثيم. The note on كالمهل in 44:45 explicitly refers back to it. |
| 56:32, 56:34 | Safi relates مقطوعة to فاكهة. His note on أنشأناهنّ refers to فرش and gives a possible adjectival reading. |
| 80:14 | Safi explicitly links بأيدي in 80:15 to مرفوعة. |
| 82:11 | The footnote on يعلمون in 82:12 gives an alternative grammatical link to كاتبين. |

## Shared syntax added in the latest review

| Ayat | Scope of the shared passage |
| --- | --- |
| 22:43, 50:13 | Both lists continue the subjects of كذّبت. At 50:13 the note explains كلّ قوم منهم. |
| 26:58, 44:26, 74:13, 78:16 | The coordinated phrases continue the constructions governed by أخرجناهم, تركوا, جعلت and نخرج respectively. |
| 56:29–31 | The phrases continue the predicate beginning with في سدر. The note gives another reading of the predicate. |
| 85:2–3, 89:2–3, 95:2 | The opening oaths share an explanation of the oath and its answer, including relevant alternate readings. |

The reader and search results share the same boundaries. Joint explanations retain their notes at each applicable ayah. At 21:100 the import repeats three syntax sentences verbatim under morphology. The reader displays them once under syntax. No source rows were changed.

## Opening letters

At 28:1, 30:1, 31:1, 32:1, 40:1, 41:1, 45:1 and 46:1, the printed commentary proceeds past the opening letters. Each Grammar entry explicitly cites [Safi at 2:1, p. 31](https://mc.dlib.nyu.edu/files/books/princeton_aco000103/princeton_aco000103_lo.pdf#page=35) and preserves his explanation and footnote. Applying that passage here is an editorial decision. The eight entries retain the source ID of 2:1.

## Remaining entries

**Daas** has no distinct explanation in the imported passage for five ayat. The 11:121–123 and 37:96–100 passages skip over the flagged ayah. The other three passages end with the preceding ayah.

SurahQuran also shows no Daas entry at [11:122](https://surahquran.org/e3rab-aya-122-sora-11.html), [25:59](https://surahquran.org/e3rab-aya-59-sora-25.html), [37:98](https://surahquran.org/e3rab-aya-98-sora-37.html), [39:64](https://surahquran.org/e3rab-aya-64-sora-39.html), [79:19](https://surahquran.org/e3rab-aya-19-sora-79.html).

The [Quranpedia transcription](https://quranpedia.net/book/25003) has the same five gaps. A printed Daas edition remains unchecked.

**Safi** has seven remaining syntax gaps. Only 85:15 lacks material under every heading. The [printed edition, p. 295](https://mc.dlib.nyu.edu/files/books/princeton_aco000117/princeton_aco000117_lo.pdf#page=299) groups 85:12–16 without separately analysing 85:15.

Six have material under other headings. The reader preserves those headings.

- الفوائد covers 19:1, 20:1, 42:1 and 42:2. The joint discussion of حم and عسق includes grammatical remarks under the author’s original heading.
- الصرف covers 78:34 and 80:16.

## Storage and corrections

The production migration populated `quran_irab_sections` on 2026-12-30. It preserved all 6,890 original rows in `hadiths_commentary`. Each stored section has a source ID, display position, ayah reference, stable entry ID, title, content and footnotes. Joint explanations have separate copies at each applicable ayah.

Each section now has its own numeric ID and book ID. The reader and search index use these records directly. Source IDs preserve provenance. The updated application excludes both original books from Tafsir indexing and blocks changes to the archived passages through the reader admin tools. This is an application restriction. Database privileges have not changed.

In admin edit mode, expand a section in Grammar or Rhetoric and choose **Edit section**. Edit the Arabic and Markdown footnotes together. Save checks for conflicts, validates the text and notes, and queues a durable search update in the same transaction. The reader invalidates the section cache and the worker replaces the individual search document. If a shared explanation needs a correction at multiple ayat, review each copy separately.

Run `node --import tsx scripts/irab/audit.ts` to check stored records. The audit rejects invalid book or verse references, blank text or titles, unmatched footnotes and duplicate explanations within the same book, ayah and heading. Ten repeated headings contain distinct explanations. No section is required for an ayah without material.

For a fresh database with the same imports, run `node --import tsx scripts/irab/migrate.ts` to validate the source, then add `--apply` to populate the table. Run `node --import tsx scripts/irab/ownership.ts` to assign independent IDs and book ownership before starting the reader or indexing. Then run `node --import tsx scripts/irab/openingLetters.ts --apply` for the eight editorial references. All three steps have run on production. The migration verifies all saved fields before commit and refuses to overwrite populated sections. Rebuild the search index at release to replace the old document IDs.

## Verification

The search projection from the saved records produced 6,231 Daas entries and 11,922 Safi entries across all four sections. Every search document had a unique ID, a single ayah reference and a matching URL. The original passages contain 7,307 footnote definitions. Shared sections and cross-references bring the stored total to 7,400. All eight new search documents include the attribution and footnote. These checks verify coverage and linking. Outside the reviewed boundaries, the migration assigned unnumbered passages by matching quoted Arabic to the ayat. Those assignments may still need editorial review.
