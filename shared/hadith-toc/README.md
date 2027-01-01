# Canonical hadith table of contents

[Export the current hierarchy](#auditing-and-exporting). The alternative index covers the native TOCs of 33 collections. Each source heading has one primary destination. A destination can be a broad subject when the source heading itself is broad. The Arabic and English source labels, original coordinates, and source order are available in the crosswalk.

Canonical Arabic titles include tashkīl. Arabic source headings govern topic names and assignments. Read a heading with its parent when a short term has several meanings. English titles serve as a secondary aid. Shared subjects have concise editorial Arabic labels, and the surah names in the tafsir branch follow Bukhari’s Arabic TOC, including its use of opening words as titles.

The editorial passes grouped the source books by subject, compared their chapter and subsection headings, and revisited large or mixed groups. A subsection can have a different canonical parent from its source parent. For example, the Quran chapters within Muslim’s book of travel prayer map to Quran topics. Generic headings such as Mishkat’s repeated section labels ordinarily inherit their enclosing subject. The index expresses what can be inferred from headings alone.

Each of the six pillars of iman and each of the five pillars of Islam has its own H1. Headings about several pillars together retain a general destination. Occasional supplications can map to a specific rite, and the remembrance and supplication chapter groups recurring times and settings across collections.

The named subsections of Stories of the prophets follow an approximate traditional sequence. Contemporary prophets appear consecutively where possible. Broad headings and accounts of earlier peoples stay at the chapter level when the source TOC does not establish a specific prophet.

The Hijri calendar chapter covers lunar months and weekdays attested in the source headings. Multi-day headings can map directly to Days of the week. Ramadan retains its existing chapter with fasting. Dhu al-Hijjah headings retain their prior subject assignments.

The crosswalk includes the two Musannafs and the hidden Zuhd collection. Visibility rules still apply. Narrator and alphabetic arrangements do not establish subjects. The topical recension of Musnad Ahmad supplies its own headings. Other compilations retain their own topic paths without duplicating their linked originals in the combined Index.

Use the most specific subject supported by the Arabic heading. A native chapter may contain unrelated subjects. For example, Abu Dawud’s Witr chapter includes Quran recitation and supplication. A heading about the number of rak‘ahs in Witr belongs under Witr, while a heading about recitation in general belongs under the Quran. Generic section names in Mishkat inherit the enclosing subject. Keep combined headings at a shared parent when their text does not justify a single narrower choice.

For editorial review, compare the Arabic heading in its native context with the whole proposed path. The initial assignments include rule-assisted classifications. Broad and mixed headings, especially in the two Musannafs, need individual review before treating the classifications as definitive.

## Reading the data

MySQL is authoritative. Export a portable snapshot from MySQL for bootstrap and full regression tests. It contains the topics in reading order. Each has an ID, an Arabic primary label in `title`, an English label in `title_en` and a parent. A null parent denotes H1. Paths can end at any level through H4. A parent includes its direct assignments and those of all descendants. Canonical IDs remain the link targets even when the numbering changes. Native TOC coordinates are unchanged. Within each source alias, each topic lists the native TOC row IDs assigned to it. The ID of a heading is distinct from its chapter number. The source digests cover the Arabic and English titles, identities, levels and coordinates and allow changes to the underlying edition to be detected.

The library API exposes three read-only views.

| Path under /api/v1 | Result |
| --- | --- |
| /hadith-toc | Ordered hierarchy and included source aliases |
| /books/{alias}/canonical-toc/headings | Original source headings and their canonical topic IDs for a mapped collection |
| /books/{alias}/canonical-toc | Reference numbers and entry IDs grouped in canonical order for a mapped collection or a virtual hadith book |

Lulu Marjan follows Muslim’s canonical assignments by Arabic heading. Shortened titles and repeated labels are resolved using their surrounding headings. Its unqualified باب under صفات المنافقين وأحكامهم inherits the topic of Muslim’s corresponding book.

Bulugh, Hisn, Nawawi’s Forty, Ibn Rajab’s Fifty, Riyad, Mishkat, Lulu Marjan, al-Mujtaba min ʿAmal al-Yawm wa-l-Laylah, al-Nawawi’s Adhkar, Fadail, al-Nasai’s ʿAmal al-Yawm wa-l-Laylah and al-Saati’s topical Musnad Ahmad have their own mapped TOCs and are marked virtual in IslamDB. A virtual reference uses its collection’s mapped heading first, then the linked physical hadith’s mapped heading. An entry without either link appears under `unmapped`. In the shadow reader, each exact canonical topic forms one group. A parent’s own reports come first, followed by its descendants in TOC order. Within each group, physical entries retain source order and virtual entries retain virtual-number order.

Edition-specific findings are stored in the collection’s `books.properties.tocEditionNotes`, keyed by native TOC ID. The headings API and crosswalk include the note and its two source links. Search indexes the note with its local heading. The source Arabic title stays empty when the cited edition has no separate heading.

## Reader addresses

Use `/<book>/canonical/<topic-id>` for durable links. Numeric addresses resolve to this link using the current global numbering and only topics populated in that book. For example, `/bukhari/11/1/5/1` and `/bukhari/canonical/11/1/5/1` resolve to `/bukhari/canonical/straightening-rows`.

- The combined Index supports `/index/11` through `/index/11/1/5/1`.
- Physical and virtual collections keep their own native one-, two- and three-part paths. Use `/bukhari/canonical/11/1/5` for the canonical parent. Removing the last number from a bare four-part path switches back to the native TOC.
- Unavailable topics return 404. Numbering may change when the hierarchy is edited.

## Database and releases

The API reads the hierarchy from `hadith_canonical_nodes` in ordinal order. Parents must precede children. Keep IDs stable when moving or renaming topics. Register each participating book in `hadith_canonical_sources` with its reading order and reviewed source digest. Each native TOC ID has one destination in `hadith_canonical_assignments`. Keep the earlier `hadith_canonical_topics` and `hadith_toc_canonical` tables intact for older releases.

For a **new database only**, export a snapshot from the populated database first. On the target, run `npx tsx scripts/check-hadith-toc.ts --preview toc-backup.json` to compare it with the source editions, then `npx tsx scripts/check-hadith-toc.ts --bootstrap toc-backup.json`. Bootstrap creates the tables and triggers and inserts the reviewed data in one transaction. The existing revision row prevents accidental reimport.

Make subsequent edits in a transaction. Triggers advance `hadith_canonical_revisions` as nodes, sources or assignments change. The API polls the revision every 15 seconds, validates changed hierarchies and swaps the in-memory model as a unit. An invalid hierarchy leaves the last loaded model in memory and logs an error. Review heading changes before recording a new source digest.

## Auditing and exporting

The default audit reads MySQL. It checks the bilingual hierarchy, source digests and assignment coverage. Every registered book must have headings, every assignment must belong to a registered source and every topic must have a heading mapped directly or through a descendant. Supply a CSV path for the bilingual crosswalk, or use `--snapshot` to export the database for backup. Use `--outline` for a bilingual Markdown outline. Keep generated files outside version control. The default tests use a small offline fixture. Set `ISLAMDB_TOC_SNAPSHOT` to run the source-specific assertions against the full export.

```sh
npx tsx scripts/check-hadith-toc.ts
npx tsx scripts/check-hadith-toc.ts source-crosswalk.csv
npx tsx scripts/check-hadith-toc.ts --snapshot toc-backup.json --outline toc-outline.md
ISLAMDB_TOC_SNAPSHOT=toc-backup.json npx tsx --test test/{hadith-index,canonical-paths,book-downloads,meilisearch}.test.ts
```

For release, coordinate the API and reader cutover with the scoped Meilisearch update. Repeat after changes to indexed labels or mappings. The scoped scan includes both current assignments and previously categorized heading documents. This allows an unmapped heading to retain its introduction while losing its old category, or to leave the index if it has no searchable content. Check that the final dry run reports zero pending changes.

```sh
npm run reindex:search -- --canonical-toc --dry-run
npm run reindex:search -- --canonical-toc
npm run reindex:search -- --canonical-toc --dry-run
```

## The Hadith Index

Register the virtual book with `server/sql/hadith-index.sql`. Its catalog alias is `index`. The catalog stores the title and description. The reader generates membership from live canonical mappings and lists each original hadith ID once. An original’s own canonical heading takes precedence. For Musnad Ahmad alone, the first mapped reference in the visible `ahmad-topical` collection (by ordinal, then ID) supplies the topic when the original lacks one. Only links to `ahmad` qualify. The topical collection retains every occurrence under its own mapped heading, including entries that refer to `misc`. New visible, non-virtual hadith collections join automatically when their source mappings are applied. Within each heading, original book ordinal, alias and source reading order determine the sequence. Exports use the same originals.

For al-Sunan al-Kubra and al-Matalib al-Aliyah, broad source headings supply the subject where a narrower match is unavailable. Combined surah headings stay under Tafsir. The merits of lands and cities have their own chapter.
