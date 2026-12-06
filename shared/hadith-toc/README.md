# Canonical hadith table of contents

[Read the hierarchy](outline.md). The alternative index covers the native TOCs of 22 collections. Each source heading has one primary destination. A destination can be a broad subject when the source heading itself is broad. The Arabic and English source labels, original coordinates, and source order are available in the crosswalk.

Arabic source headings govern topic names and assignments. Read a heading with its parent when a short term has several meanings. English titles serve as a secondary aid. Shared subjects have concise editorial Arabic labels, and the surah names in the tafsir branch follow Bukhari’s Arabic TOC, including its use of opening words as titles.

The editorial passes grouped the source books by subject, compared their chapter and subsection headings, and revisited large or mixed groups. A subsection can have a different canonical parent from its source parent. For example, the Quran chapters within Muslim’s book of travel prayer map to Quran topics. Generic headings such as Mishkat’s repeated section labels ordinarily inherit their enclosing subject. The index expresses what can be inferred from headings alone.

Each of the six pillars of iman and each of the five pillars of Islam has its own H1. Headings about several pillars together retain a general destination. Occasional supplications can map to a specific rite, and the daily remembrance chapter groups recurring times and settings across collections.

## Reading the data

In [canonical.json](canonical.json), topics appear in reading order. Each has an ID, an Arabic primary label in `title`, an English label in `title_en` and a parent. A null parent denotes H1. Within each source alias, each topic lists the native TOC row IDs assigned to it. The ID of a heading is distinct from its chapter number. The source digests cover the Arabic and English titles, identities, levels and coordinates and allow changes to the underlying edition to be detected.

The library API exposes three read-only views.

| Path under /api/v1 | Result |
| --- | --- |
| /hadith-toc | Ordered hierarchy and included source aliases |
| /books/{alias}/canonical-toc/headings | Original source headings and their canonical topic IDs for a mapped collection |
| /books/{alias}/canonical-toc | Reference numbers and entry IDs grouped in canonical order for a mapped collection or a virtual hadith book |

Lulu Marjan follows Muslim’s canonical assignments by Arabic heading. Shortened titles and repeated labels are resolved using their surrounding headings. Its unqualified باب under صفات المنافقين وأحكامهم inherits the topic of Muslim’s corresponding book.

Riyad, Mishkat, Lulu Marjan, al-Mujtaba min ʿAmal al-Yawm wa-l-Laylah, al-Nawawi’s Adhkar and al-Nasai’s ʿAmal al-Yawm wa-l-Laylah have their own mapped TOCs and are marked virtual in IslamDB. A virtual reference uses its collection’s mapped heading first, then the linked physical hadith’s mapped heading. An entry without either link appears under `unmapped`. In the shadow reader, each exact canonical topic forms one group. A parent’s own reports come first, followed by its descendants in TOC order. Within each group, physical entries retain source order and virtual entries retain virtual-number order.

Edition-specific findings are stored in the collection’s `books.properties.tocEditionNotes`, keyed by native TOC ID. The headings API and crosswalk include the note and its two source links. Search indexes the note with its local heading. The source Arabic title stays empty when the cited edition has no separate heading.

## Applying the mappings

MySQL stores the hierarchy in `hadith_canonical_topics`. Each native heading has a single `hadith_toc_canonical` row linking `toc_id` to `topic_id`. The heading and virtual-book APIs use these assignments. Meilisearch heading documents carry `canonicalTopic`, `canonicalTitle` and `canonicalTitleEn`; the filterable `category` field contains the topic ID. Authored introductions retain their existing document IDs and corpus.

After reviewing the source digests and assignments, apply them to the target database before starting code that uses the canonical tables. The import validates each source and commits the mappings in one transaction. Run the scoped search update against the same database and index. Both commands support reruns.

```sh
npx tsx scripts/check-hadith-toc.ts --apply
npm run reindex:search -- --canonical-toc
```

Use `npm run reindex:search -- --canonical-toc --dry-run` to compare the indexed heading documents with MySQL. A synchronized index reports zero upserts and zero deletions.

## Checking and exporting the crosswalk

Run the following from the project root against the local corpus. Supply an output filename to export one CSV row per source heading with both source titles, original coordinates, topic ID and the full canonical path in both languages. The `canonical_h1_ar` through `canonical_h3_ar` fields carry the Arabic path. The existing unsuffixed path fields carry the English labels.

```sh
npx tsx scripts/check-hadith-toc.ts
npx tsx scripts/check-hadith-toc.ts source-crosswalk.csv
```

Update the shared TOC revision when changing assignments or the hierarchy so cached reader pages use the revised model. Review new or changed source headings before updating their assignments and source digest. The audit detects missing and obsolete mappings, duplicate assignments, invalid paths and changes to the source headings.
