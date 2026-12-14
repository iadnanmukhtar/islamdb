import assert from "node:assert/strict";
import test from "node:test";
import { adjacentSurahs, coveredDivisions, coveredSurahs, divisionPassages, firstCoveredRange, isReverseSurahOrder, type TafsirRanges } from "../shared/tafsir-order.js";
import { contentEditTags, readerBodyTags, readerResponseTags } from "../shared/reader-body-tags.js";

// Missing surahs and incomplete ayah ranges must not become navigation targets.
const ranges: TafsirRanges = { 113: [[2, 3], [5, 5]], 112: [], 110: [[1, 2]], 109: [[4, 6]] };

test("book direction changes only surah order and stops at the covered boundaries", () => {
  const reverse = isReverseSurahOrder({ surah_dir: "1" });
  assert.deepEqual(coveredSurahs(ranges, reverse), [113, 110, 109]);
  assert.deepEqual(adjacentSurahs(113, reverse, ranges), {previous: undefined, next: 110});
  assert.deepEqual(adjacentSurahs(112, reverse, ranges), {previous: 113, next: 110});
  assert.deepEqual(adjacentSurahs(109, reverse, ranges), {previous: 110, next: undefined});
  assert.deepEqual(adjacentSurahs(110, false), {previous: 109, next: 111});
  assert.deepEqual(firstCoveredRange(ranges, 113, 1, 4), [2, 3]);
  assert.equal(firstCoveredRange(ranges, 113, 4, 4), undefined);
  assert.deepEqual(firstCoveredRange(ranges, 113, 4, 5), [5, 5]);
});

test("division starts stay inside coverage and keep the containing commentary range", () => {
  assert.deepEqual(divisionPassages(ranges, true, "109:5", "113:1"), [
    {surah: 110, ayah: 1, endAyah: 2}, {surah: 109, ayah: 4, endAyah: 6},
  ]);
  const divisions = [
    { start: "109:1", end: "109:6" }, { start: "110:1", end: "110:3" },
    { start: "111:1", end: "112:4" }, { start: "113:1", end: "113:3" },
    { start: "113:4", end: "114:6" },
  ];
  assert.deepEqual(coveredDivisions(divisions, ranges, true).map(d => d.division.start), ["113:1", "113:4", "110:1", "109:1"]);
});

test("a commentary edit refreshes the reverse book's coverage and all dependent navigation", () => {
  const book = {surah_dir: 1};
  const tags = contentEditTags(["commentary:88"]);
  for (const dependencies of [
    readerBodyTags(ranges, ["tafsir-ranges", 7]), readerBodyTags({}, ["tafsir-drawer", 7]),
    readerResponseTags("/reader/quran/drawer/easy-tajwid", {}),
    readerBodyTags({book, ranges}), readerBodyTags({book, tafsirReader: true}),
  ]) assert(dependencies.some(tag => tags.includes(tag)));
  assert.deepEqual(readerBodyTags({book: {surah_dir: 0}, tafsirReader: true}), []);
  assert.deepEqual(readerResponseTags("/reader/quran/drawer", {}), []);
});

test("the introduction and its first lesson refresh when either article membership or coverage changes", () => {
  const book = {surah_dir: 1};
  const article = {book, tafsirIntroduction: {navigationSlug: "example"}, items: [{id: 42, intro_en: "Preface"}]};
  const lesson = {book, tafsirReader: true, introductions: []};
  const forward = {book: {surah_dir: 0}, tafsirIntroduction: {first: {invocation: true}}};
  for (const data of [article, lesson, forward]) {
    const tags = readerBodyTags(data);
    for (const edit of ["heading:55", "commentary:88"])
      assert(contentEditTags([edit]).some(tag => tags.includes(tag)));
  }
  assert(readerBodyTags(article).includes("heading:42"));
  assert(readerBodyTags([], ["tafsir-introductions", 7]).includes("reader:introductions"));
  assert(readerBodyTags({canonicalHref: "/book/introduction#article-0"}).includes("reader:introductions"));
});
