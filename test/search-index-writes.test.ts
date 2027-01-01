import assert from "node:assert/strict";
import test from "node:test";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import type { Index } from "meilisearch";
import type { Document } from "../server/features/search/searchService.js";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { buildIndexDocuments, indexDocumentsById, indexedCanonicalHeadings, indexedVirtualOwners } =
  await import("../server/features/search/indexDocuments.js");
const { toDocument } = await import("../server/features/search/searchService.js");

const report = {
  sourceId: "21", reportId: "21", corpus: "hadith", book: "bukhari", bookOrdinal: "12", url: "/bukhari:1",
  title: "Bukhari 1", original: "Report", sourceNotes: "Source note",
};

test("bulk and targeted writes replace every placement from SQL and keep the languages separate", async () => {
  const placements = [
    { hadithId: 21, id: 7, book: "riyad", bookOrdinal: "5", num: "1", title: "Riyad 1", note: "نَصّ\nثان", note_en: "**First**\nSecond" },
    { hadithId: 21, id: 8, book: "riyad", num: "264b", title: "Riyad 264b", note: null, note_en: "" },
    { hadithId: 21, id: 9, book: "nawawi40", num: "1-2", title: "Nawawi 1-2", note: "شرح", note_en: null },
  ];
  const query: typeof import("../server/db.js").rows = async (sql, params) => {
    if (sql.includes("sourceId")) return [{ ...report }] as RowDataPacket[];
    if (sql.includes("FROM hadiths_virtual v")) {
      assert.deepEqual(params, ["21"]);
      assert.match(sql, /vb.hidden=0 AND v.hadithId IN/);
      return placements as RowDataPacket[];
    }
    return [];
  };
  const conn = { execute: async (...args: Parameters<typeof query>) => [await query(...args)] } as unknown as PoolConnection;
  const batch = [{ ...report }];
  const bulk = () => buildIndexDocuments("record", batch, query);
  const targeted = () => indexDocumentsById(conn, "record", ["21"]);
  const [original] = await bulk();
  assert.equal(original.bookOrdinal, 12);
  const [hidden] = await buildIndexDocuments("record", [{ ...report, hidden: 1 }], query);
  assert.equal(hidden.bookOrdinal, 5);
  assert.deepEqual(original.references, ["bukhari:1", "riyad:1", "riyad:264b", "nawawi40:1-2"]);
  assert.deepEqual(original.virtualReferences!.map(v => [v.id, v.notes]), [
    ["7", { ar: "نَصّ\nثان", en: "**First**\nSecond" }],
    ["8", { ar: null, en: "" }],
    ["9", { ar: "شرح", en: null }],
  ]);
  assert.deepEqual(await bulk(), [original]);
  assert.deepEqual(await buildIndexDocuments("record", [{ ...report }, { ...report }], query), [original]);
  assert.deepEqual(await targeted(), [original]);
  placements[0].note_en = null;
  placements[0].num = "1a";
  const [edited] = await targeted();
  assert.deepEqual(await bulk(), [edited]);
  assert.equal(edited.references![1], "riyad:1a");
  assert.deepEqual(edited.virtualReferences![0].notes, { ar: "نَصّ\nثان", en: null });
  assert.deepEqual(edited.virtualReferences!.slice(1), original.virtualReferences!.slice(1));
  assert.doesNotMatch(edited.virtualText!.riyad[0], /second/);
  placements.length = 0;
  const [unlinked] = await bulk();
  assert.deepEqual(await targeted(), [unlinked]);
  assert.equal(unlinked.book, "bukhari");
  assert.deepEqual(unlinked.references, ["bukhari:1"]);
  assert.equal(unlinked.virtualReferences, undefined);
  assert.equal(unlinked.virtualText, undefined);
  assert.match(unlinked.normalized_text, /source note/);
});

test("incomplete manual projections and failed placement lookups cannot erase virtual notes", async () => {
  assert.throws(() => toDocument("record", report), /Load all virtual references/);
  assert.throws(() => toDocument("record", { ...report, virtualReferences: [{ id: "7", notes: "flat" }] }),
    /Arabic and English/);
  await assert.rejects(buildIndexDocuments("record", [{ ...report }], async sql => {
    if (sql.includes("FROM hadiths_virtual v")) throw Error("Placement query failed");
    return [];
  }), /Placement query failed/);
});

test("a manual book refresh includes prior owners after links move or disappear", async () => {
  const index = {
    async getDocuments({ filter, offset }: { filter: string; offset: number }) {
      assert.equal(filter, 'virtualReferences.book = "riyad"');
      const results = Array.from({ length: offset === 0 ? 500 : 1 }, (_, i) => ({ sourceId: String(i + offset) }));
      return { total: 501, results };
    },
  } as unknown as Index<Document>;
  const owners = await indexedVirtualOwners(index, { book: "riyad" });
  assert.equal(owners.size, 501);
  assert.ok(owners.has("500"));
});

test("every book-backed bulk and admin projection reads the current catalog ordinal", async () => {
  const { indexSources } = await import("../server/features/search/sources.js");
  for (const [source, projection] of Object.entries(indexSources)) {
    if (source === "article" || source === "studyNote") continue;
    assert.match(projection.fields, /\bb\.ordinal bookOrdinal\b/, source);
  }
  const sections = await buildIndexDocuments("irab", [{
    sourceId: "7", book: "irab-al-quran", bookOrdinal: "106",
    entryId: "jadwal_7_0", surah: 1, ayah: 2, title: "الإعراب المفصل", content: "الحمد", notes: "",
  }]);
  assert.equal(sections.length, 1);
  assert.equal(sections[0].bookOrdinal, 106);
});

test("canonical refresh also checks formerly mapped headings and excludes unrelated introductions", async () => {
  const index = {
    async getDocuments({ filter, offset }: { filter: string; offset: number }) {
      assert.equal(filter, 'corpus IN ["intro","toc"] AND category IS NOT EMPTY');
      return { total: 3, results: offset ? [{ sourceId: "77" }] : [{ sourceId: "10" }, {sourceId: "42"}] };
    },
  } as unknown as Index<Document>;
  assert.deepEqual(await indexedCanonicalHeadings(index), new Set(["10", "42", "77"]));
});

test("canonical refresh stops when the index scan is truncated", async () => {
  const index = { getDocuments: async () => ({total: 1, results: []}) } as unknown as Index<Document>;
  await assert.rejects(indexedCanonicalHeadings(index), /Incomplete indexed source scan/);
});
