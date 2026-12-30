# Ayah Study editorial records

The production migration on 2026-12-30 preserved the imported JSON in `quranpedia_records`. The updated reader, dictionary and indexer take editorial text from `quran_study_notes` and ayah references, order, source details and permanent reader links from `quran_study_links`. Replacing a source import does not replace approved corrections. Treebank, Qiraat, Similar, Mutashabihat, Daas and Safi retain their own storage.

| Dataset | Editable records | Ayah placements |
| --- | ---: | ---: |
| Gloss | 20,210 | 20,210 |
| Rhetoric | 8,137 | 10,797 |
| Concise Grammar | 5,940 | 6,002 |
| Abrogation | 182 | 182 |
| Total | 34,469 | 37,191 |

## Editorial decisions

- Gloss retains the existing link keys. A change in wording no longer generates a new key. Only a vocalized corpus lemma links to dictionary entries. Definitions without a lemma remain in their ayah context. At 86:15 the Ibn al-Haʾim definition consisted only of a period. The archive retains that row. Ibn al-Jawzi’s definition is still available.
- Before the attribution review, Rhetoric shared 1,154 notes across two or more ayat. Whitespace differences were ignored when grouping otherwise identical text. Each placement keeps its own source credits and reader key. Two versions of Fadil al-Samarrai’s comparison of 2:33 and 24:29 differed by a leading list marker. One was filed at 2:32 despite explicitly quoting 2:33. Both source IDs are credited at 2:33 and 24:29. The incorrect placement at 2:32 was removed. The audit cannot establish that every thematic cross-reference is intentional.
- Al-Kharrat has 5,895 original entries. The review found no extra numbered headings embedded in those entries. The first 25 additional placements are editorial excerpts, each quoting the joint clause in the following ayah’s analysis. The reader cites the source ayah. The original entry stays intact. The excerpt is separately editable. The following review added 82 more placements.
- Abrogation keeps the author, title and page. All 182 editable texts round-trip to the source HTML exactly. Ayah brackets retain the quotation styling. Double square brackets mark surah references. Single square brackets remain editorial text. Line breaks are preserved.

The first 25 concise Grammar excerpts appear at 2:155, 3:33, 7:104, 7:130, 10:96, 15:80, 23:1, 26:132, 28:69, 31:2, 39:30, 44:43, 44:51, 50:13, 54:1, 54:54, 56:5, 69:34, 70:20, 74:46, 80:21, 91:7, 94:2, 108:1 and 114:1. For example, the explanation under 70:21 explicitly discusses both occurrences of إذا, including the one in 70:20.

## Second alignment review

All 6,236 ayat have at least one syntax entry across Daas, Safi and Al-Kharrat. The remaining 234 references below lack an entry specifically in Al-Kharrat. The [scanned edition of المجتبى من مشكل إعراب القرآن الكريم](https://archive.org/details/talib-al-ilm-f9d8c5d2-1ab8-49c7-b0b7-c87be96ad883) has no separate numbered entries for these ayat. This does not rule out discussion within another entry.

The scan review located verse ornaments on pages 4–1494. Excluding two closing ornaments on wrapped lines (pp. 69 and 1026) left 5,895 headings in sequence. All 897 imported page breaks aligned with the scan. The printed numbers on either side of all 190 stretches containing the 234 gaps matched the imported headings. The table gives the pages of those surrounding headings, grouped by page span.

The review added 20 verbatim excerpts and 62 links to existing notes. Of those links, 50 cover matching verses and 12 refer to grammatical relationships across adjacent or related ayat. The placement is an editorial decision. Each additional placement cites its actual source. For example, all 31 occurrences of the refrain in surah 55 now refer to the explanation at 55:13. The note at 18:89 points to 18:85 and was left there even though 18:92 repeats the same verse text. The [review script](../scripts/ayah-study/review.ts) lists each source and target.

Six pairs of Rhetoric notes differed only in leading list markers and spacing. Their links now use one active explanation per pair. Each placement retains its sources and reader key. The six superseded records remain in the database for provenance. All 10,364 Gloss placements with dictionary links matched the vocalized corpus lemma after NFC normalization.

## Rhetoric attribution review

On 2026-12-30 the production review compared all 8,933 active Rhetoric notes, including occurrences across ayat. The comparison accounted for punctuation, whitespace, Arabic character and numeral variants, program headings, introductory verse labels and parenthetical author credits. Similar wording alone was insufficient. Short cross-references can point to different surahs, and passages with extra analysis can have distinct editorial value.

The review consolidated 626 groups, retiring 796 records with merge pointers. Each ayah retains its own source credits. At 55:13 the surviving برنامج لمسات بيانية placement credits both source records 48100 and 49030. Where multiple copies appeared together, the earliest placement kept its reader key. A previously bookmarked key for a removed copy may no longer select a specific panel. The original imports remain unchanged.

All 10,889 distinct source and ayah associations were preserved. The public API returned the expected counts and source IDs at all 47 ayat that lost a duplicate panel. Only the 626 surviving search documents and 796 retired IDs required updates. All 10,797 live search placements matched the database. This was a production data correction after migration. Restore the reviewed tables from a current backup to reproduce these editorial decisions on a fresh installation.

## Editing and operation

Use **Edit section** in admin edit mode. The shared count in Rhetoric and concise Grammar indicates how many ayat will reflect the change. A save checks the original text, writes the correction and queues a search update in the same transaction. Reader and dictionary responses are tagged by note ID. Shared notes have one search result with all their references.

Run `node --import tsx scripts/ayah-study/audit.ts` for a read-only check of records, source metadata, links, canonical references, duplicate Rhetoric text and search output. It also compares individual reindexing with the full projection for a sample from each dataset.

Production staging runs both compiled audits automatically before activation. To repeat the check with database access after building the API and reader, run `node scripts/check-staged-release.mjs --audit-study`. Plain local startup checks remain database-free. Either audit can block activation. The checks build search documents in memory without querying or modifying the live index. A missing entry for an individual author is allowed.

For a fresh installation with the same imported datasets, validate with `node --import tsx scripts/ayah-study/migrate.ts` and add `--apply` once. The migration refuses to overwrite a populated table. Then run `node --import tsx scripts/ayah-study/review.ts --apply` for the second alignment review. Production is already populated. Rebuild the search index at release to retire the prior generated document IDs.

## Ayat without a concise entry

| Surah | Ayat without a separate entry | Printed pages |
| --- | --- | --- |
| 1 | 3 | 4 |
| 2 | 43 | 19 |
| 2 | 50 | 20 |
| 2 | 53 | 20–21 |
| 2 | 56 | 21 |
| 2 | 182 | 64–65 |
| 2 | 194, 195 | 69 |
| 2 | 227 | 80–81 |
| 2 | 244 | 87–88 |
| 3 | 27 | 114 |
| 3 | 31, 32 | 115–116 |
| 3 | 43 | 118–119 |
| 3 | 48 | 119–120 |
| 3 | 63 | 123 |
| 3 | 68 | 124 |
| 3 | 82 | 127–128 |
| 3 | 90 | 130 |
| 3 | 109 | 134–135 |
| 4 | 5 | 163–164 |
| 4 | 8 | 164–165 |
| 4 | 52 | 179–180 |
| 4 | 76 | 186–187 |
| 4 | 99, 100 | 195 |
| 4 | 106 | 196–197 |
| 4 | 132 | 203 |
| 4 | 136 | 204 |
| 4 | 138 | 204–205 |
| 4 | 158 | 209 |
| 4 | 167 | 211–212 |
| 5 | 29, 30 | 225 |
| 5 | 39 | 228 |
| 5 | 85, 87 | 244 |
| 5 | 98 | 247 |
| 5 | 118 | 254 |
| 6 | 11 | 258 |
| 7 | 1 | 307–308 |
| 7 | 15 | 310–311 |
| 7 | 25 | 313 |
| 7 | 31 | 315 |
| 7 | 78 | 328 |
| 7 | 91 | 331 |
| 7 | 125 | 338 |
| 7 | 144 | 342–343 |
| 7 | 199 | 358 |
| 9 | 15 | 387 |
| 9 | 119 | 418 |
| 10 | 1 | 421–423 |
| 10 | 25 | 430 |
| 10 | 79 | 446 |
| 10 | 86 | 447 |
| 11 | 115 | 488–489 |
| 11 | 122, 123 | 490–491 |
| 12 | 1 | 490–491 |
| 12 | 27 | 499 |
| 12 | 55 | 507 |
| 15 | 17 | 555 |
| 17 | 50 | 617 |
| 18 | 92 | 659 |
| 19 | 1 | 663–664 |
| 19 | 28 | 669 |
| 20 | 1 | 682–684 |
| 20 | 26 | 688 |
| 20 | 32 | 688–689 |
| 20 | 34 | 689 |
| 23 | 48 | 772 |
| 26 | 1 | 826–827 |
| 26 | 58 | 836 |
| 26 | 66 | 837–838 |
| 26 | 73 | 838 |
| 26 | 101 | 842–843 |
| 26 | 134 | 847 |
| 26 | 151 | 849 |
| 26 | 181, 182 | 853 |
| 28 | 1 | 882–883 |
| 29 | 30 | 916–917 |
| 35 | 21 | 1002 |
| 40 | 1 | 1092–1093 |
| 41 | 1 | 1115–1116 |
| 42 | 1, 2 | 1130–1131 |
| 43 | 1 | 1145–1146 |
| 44 | 1 | 1165–1166 |
| 44 | 26 | 1170 |
| 45 | 1 | 1174–1175 |
| 46 | 1 | 1184–1185 |
| 48 | 3 | 1208 |
| 52 | 4, 5, 6, 10 | 1241 |
| 52 | 17 | 1242 |
| 52 | 35, 37 | 1245 |
| 52 | 39 | 1245–1246 |
| 53 | 44 | 1254 |
| 53 | 60 | 1256 |
| 54 | 47 | 1264 |
| 55 | 6 | 1266 |
| 56 | 29, 30, 31, 34 | 1276 |
| 56 | 43 | 1277 |
| 56 | 46 | 1277–1278 |
| 56 | 49 | 1278 |
| 56 | 72 | 1281 |
| 56 | 92, 94 | 1284 |
| 68 | 4 | 1346 |
| 68 | 16 | 1348 |
| 68 | 31 | 1350 |
| 69 | 39 | 1360–1361 |
| 69 | 45, 46 | 1361 |
| 69 | 51 | 1362 |
| 70 | 12, 18 | 1364 |
| 70 | 26 | 1365 |
| 71 | 18 | 1371 |
| 72 | 20 | 1377–1378 |
| 73 | 4 | 1380 |
| 74 | 4 | 1384 |
| 74 | 13, 14 | 1385 |
| 74 | 21, 22, 23 | 1386 |
| 74 | 41 | 1388 |
| 74 | 44, 45 | 1389 |
| 75 | 2 | 1391 |
| 75 | 8, 9 | 1391–1392 |
| 75 | 16 | 1392–1393 |
| 75 | 21 | 1393 |
| 75 | 29 | 1394 |
| 75 | 38 | 1395 |
| 77 | 4 | 1402 |
| 77 | 9, 10 | 1402–1403 |
| 77 | 17 | 1403 |
| 78 | 9, 10, 11, 13, 20 | 1408 |
| 79 | 3, 4 | 1412 |
| 79 | 22, 23 | 1414 |
| 79 | 29 | 1415 |
| 79 | 36, 38 | 1416 |
| 80 | 11, 14 | 1419 |
| 80 | 26, 27, 28, 29, 31 | 1420 |
| 80 | 35, 36 | 1421 |
| 81 | 3, 4, 5, 6, 7, 8, 10, 11, 12, 13 | 1423 |
| 81 | 18 | 1424 |
| 81 | 25 | 1424–1425 |
| 82 | 2, 4 | 1426 |
| 82 | 13, 14 | 1427 |
| 83 | 3 | 1429 |
| 83 | 18 | 1430–1431 |
| 83 | 22 | 1431 |
| 83 | 32 | 1432 |
| 84 | 5 | 1434 |
| 85 | 3 | 1438 |
| 86 | 12 | 1442 |
| 87 | 4 | 1444 |
| 87 | 13, 18 | 1445 |
| 88 | 15, 16 | 1447 |
| 88 | 20 | 1448 |
| 89 | 3 | 1450 |
| 89 | 18 | 1452 |
| 89 | 30 | 1454–1455 |
| 90 | 9, 16 | 1456 |
| 90 | 19 | 1456–1457 |
| 91 | 1 | 1457–1458 |
| 91 | 3, 4, 6, 9, 10 | 1458 |
| 92 | 6, 9 | 1460 |
| 92 | 13 | 1461 |
| 93 | 1 | 1462–1463 |
| 93 | 7, 8 | 1463 |
| 94 | 1 | 1464–1465 |
| 94 | 4 | 1465 |
| 95 | 3 | 1466 |
| 96 | 6 | 1468 |
| 96 | 12, 13 | 1469 |
| 96 | 18, 19 | 1470–1471 |
| 97 | 1 | 1470–1471 |
| 99 | 2 | 1474 |
| 99 | 8 | 1474–1475 |
| 100 | 10 | 1476 |
| 101 | 5 | 1477 |
| 102 | 8 | 1479–1481 |
| 103 | 1 | 1479–1481 |
| 107 | 7 | 1486–1487 |
| 109 | 5 | 1488 |
| 111 | 1 | 1489–1490 |
