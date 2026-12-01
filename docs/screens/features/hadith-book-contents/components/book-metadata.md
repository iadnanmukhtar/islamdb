# Bibliographic metadata and description

Inside Book details, readers see the available full title, author and death date in English and Arabic. A supplied publication year and publisher share a line. A supplied creed classification has its own entry. A valid count appears in both languages. Hadith books count ahadith, and History and Sirah books count passages. The description follows the metadata and retains source emphasis and links.

| Record or fixture | Evidence |
| --- | --- |
| Bukhari | The full titles and author are bilingual. The date is 256 AH. The count reads “Total ahadith: 7,276” and “عدد الأحاديث: 7,276”. |
| YQ Sirah | The panel has its bilingual author, biography and transcript links. Its count is 1,033 passages. |
| Controlled partial metadata | A missing English author fell back to the supplied Arabic author. Absent publication fields and counts produced no empty entries. A supplied count of zero remained visible. |
| Controlled description on the final build | Asterisks preserved the source’s speech treatment and underscores rendered ordinary italics. An internal Markdown link retained its original destination. |

[Book details implementation](../../../../../client/src/features/hadith/book-details.tsx) · [Metadata test](../../../../../client/tests/book-browsing.spec.ts)
