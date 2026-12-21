import assert from "node:assert/strict";
import test from "node:test";
import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { buildIndexDocuments, indexDocumentsById } = await import("../server/features/search/indexDocuments.js");

function verse(s: number, a: number) {
  const second = s === 113 && a >= 4;
  return {
    sourceId: String(s * 1000 + a), corpus: "quran", book: "quran", url: `/quran:${s}:${a}`,
    original: "النص", title: "Quran " + s + ":" + a, readerStamp: "stamp",
    reader_num: s + ":" + a, reader_h1: s + ".00", reader_numInChapter: a + ".00",
    reader_h2: second ? 2 : 1, reader_h3: null,
    reader_ordinal: CANONICAL_AYAH_COUNTS.slice(0, s - 1).reduce((n, count) => n + count, 1) + a,
    passageTocId: second ? 11 : new Map([[1, 2], [2, 4], [112, 6], [113, 8], [114, 13]]).get(s),
    passageNum0: (s * 1000 + a) / 1000,
  };
}

function fixture() {
  const toc: Record<string, any>[] = [];
  const queries: number[][] = [];
  function heading(s: number, start: number, end: number, h2?: number, h3?: number) {
    toc.push({
      id: String(toc.length + 1), level: h3 ? 3 : h2 ? 2 : 1, h1: s + ".00", h2: h2 ?? null, h3: h3 ?? null,
      title: h3 ? "العنوان" : null, title_en: "Heading " + (toc.length + 1),
      start: s + ":" + start, end: s + ":" + end, count: end - start + 1,
      start0: s + start / 1000, end0: s + end / 1000, surah_ayahs: CANONICAL_AYAH_COUNTS[s - 1],
    });
  }
  for (const s of [1, 2, 112, 113, 114]) {
    const first = s === 1 ? 0 : 1;
    const end = CANONICAL_AYAH_COUNTS[s - 1];
    heading(s, first, end);
    if (s === 113) {
      heading(s, 1, 3, 1);
      heading(s, 1, 2, 1, 1);
      heading(s, 3, 3, 1, 2);
      heading(s, 4, 5, 2);
    } else heading(s, first, end, 1);
  }
  const query: typeof import("../server/db.js").rows = async (sql, params = []) => {
    assert.match(sql, /t\.bookId=0 AND t\.h1 IN/);
    assert.match(sql, /t\.quran_subdivision IS NULL ORDER BY t\.h1,t\.h2,t\.level,t\.h3/);
    queries.push(params.map(Number));
    return toc.filter(h => params.includes(Number(h.h1))) as RowDataPacket[];
  };
  return { toc, query, queries };
}

test("one outline read covers disjoint surahs, shared ranges, sibling links and both Quran ends", async () => {
  const { query, queries } = fixture();
  const batch = [verse(114, 6), verse(113, 4), verse(113, 3), verse(113, 2), verse(113, 1), verse(1, 0)];
  const [end, plain, second, first, same, opening] = await buildIndexDocuments("record", batch, query);
  assert.deepEqual(queries, [[1, 2, 112, 113, 114]]);
  assert.deepEqual(first.passage, same.passage);
  assert.deepEqual(first.passage, {
    h2: { id: "8", title: null, title_en: "Heading 8", position: 1, start: "113:1", end: "113:3" },
    h3: {
      id: "9", title: "العنوان", title_en: "Heading 9", position: 1, start: "113:1", end: "113:2",
      previous: "/quran/112/1", next: "/quran/113/1/2",
    },
    previous: "/quran/112/1", next: "/quran/113/2",
  });
  assert.equal(second.passage?.h3?.previous, "/quran/113/1/1");
  assert.equal(second.passage?.h3?.next, "/quran/113/2");
  assert.equal(plain.passage?.h3, undefined);
  assert.equal(plain.passage?.previous, "/quran/113/1");
  assert.equal(plain.passage?.next, "/quran/114/1");
  assert.equal(end.passage?.previous, "/quran/113/2");
  assert.equal(end.passage?.next, null);
  assert.equal(opening.passage?.previous, null);
  assert.equal(opening.passage?.next, "/quran/2/1");
  assert.equal(opening.passage?.h2.start, "1:0");
  assert.doesNotMatch(first.normalized_text, /heading/i);
  assert.deepEqual(JSON.parse(first.readerPayload!), {
    num: "113:2", h1: "113.00", h2: 1, h3: null, numInChapter: "2.00", ordinal: 6228,
  });
});

test("a correct ayah URL cannot mask a conflicting reader payload or database link", async () => {
  const { query } = fixture();
  for (const drift of [{ reader_h2: 2 }, { reader_h3: 1 }, { reader_ordinal: 6227 },
    { passageTocId: 11 }, { passageNum0: 113.003 }])
    await assert.rejects(buildIndexDocuments("record", [{ ...verse(113, 2), ...drift }], query),
      /Inconsistent Quran passage assignment for 113:2/);
});

test("targeted writes derive the same links as rebuilds and replace previous headings on retry", async () => {
  const { toc, query, queries } = fixture();
  const row = verse(113, 2);
  const conn = { execute: async (sql: string, params: string[]) =>
    [sql.includes("h.id sourceId") ? [row] : await query(sql, params)] } as unknown as PoolConnection;
  const targeted = () => indexDocumentsById(conn, "record", [row.sourceId]);
  const [original] = await targeted();
  assert.deepEqual(queries, [[112, 113, 114]]);
  toc[8].title_en = "New title";
  const [updated] = await targeted();
  assert.equal(original.passage?.h3?.title_en, "Heading 9");
  assert.equal(updated.passage?.h3?.title_en, "New title");
  assert.deepEqual(await buildIndexDocuments("record", [row], query), [updated]);
  const [other] = await buildIndexDocuments("record", [{ ...row, corpus: "sirah" }], query);
  assert.equal(other.passage, undefined);
  assert.equal(queries.length, 3);
});

test("missing neighbours, invalid coverage and incorrect ayah identities cannot create incomplete projections", async () => {
  const { toc, query } = fixture();
  const target = () => buildIndexDocuments("record", [verse(113, 3)], query);
  await assert.rejects(buildIndexDocuments("record", [verse(113, 6)], query), /inconsistent Quran reference/);
  await assert.rejects(buildIndexDocuments("record", [verse(113, 1), { ...verse(113, 1), sourceId: "999" }], query),
    /inconsistent Quran reference/);
  toc[9].start = "113:2";
  await assert.rejects(target(), /Subsections must be consecutive/);
  toc[9].start = "113:3";
  toc[10].start = "113:5";
  await assert.rejects(target(), /gaps or overlaps/);
  toc[10].start = "113:4";
  toc[5].h2 = 4;
  await assert.rejects(target(), /Cannot index Quran 112/);
  toc[5].h2 = 1;
  toc.pop();
  await assert.rejects(target(), /Cannot index Quran 114/);
});

test("a single-ayah write rejects overlaps behind valid-looking adjacent endpoints", async () => {
  const { toc, query } = fixture();
  const target = () => buildIndexDocuments("record", [verse(113, 3)], query);
  const next = toc.at(-1)!;
  toc.push({ ...next, id: "14", h2: 2, start: "114:6", count: 1, start0: 114.006 });
  await assert.rejects(target(), /114.*gaps or overlaps/);
  toc.pop();
  toc.splice(6, 0, { ...toc[5], id: "14", h2: 2, start: "112:4", count: 1, start0: 112.004 });
  await assert.rejects(target(), /112.*gaps or overlaps/);
});
