import assert from "node:assert/strict";
import test from "node:test";
import type { Request } from "express";

process.env.ISLAMDB_MYSQL_URL = "mysql://fixture@127.0.0.1:1/islamdb_test";
const { pool } = await import("../server/db.js");
const { quranResource } = await import("../server/features/quran/quran.js");
const getRules = (range: string) =>
  quranResource({ path: "/qiraat/" + range, query: {} } as Request);

test("Qiraat Rules fetches the whole range once and preserves each word and ayah", async t => {
  t.mock.method(pool, "query", async () => [{}]);
  const first = { position: 1, word: "أَتَأْمُرُونَ", sections: [{ label: "الحالة العامة", lines: ["قراءة"] }] };
  const second = { position: 5, word: "أَنفُسَكُمْ" };
  const query = t.mock.method(pool, "execute", async (sql: string, values: number[]) => {
    assert.match(sql, /FROM quran_qiraat_rules r WHERE surah=\? AND ayah BETWEEN \? AND \? ORDER BY ayah/);
    assert.deepEqual(values, [2, 43, 44]);
    return [[{ ayah: 43, readings: [] }, { ayah: 44, readings: [first, second] }]];
  });
  assert.deepEqual(await getRules("2/43/44"), { items: [{ ...first, ayah: 44 }, { ...second, ayah: 44 }] });
  assert.equal(query.mock.callCount(), 1);
});

test("Qiraat Rules distinguishes an empty ayah from a missing row and rejects invalid ranges", async t => {
  t.mock.method(pool, "query", async () => [{}]);
  const query = t.mock.method(pool, "execute", async () => [[{ ayah: 1, readings: [] }]]);
  assert.deepEqual(await getRules("1/1/1"), { items: [] });
  await assert.rejects(getRules("1/1/2"), { status: 404 });
  await assert.rejects(getRules("1/2/1"), { status: 400 });
  await assert.rejects(getRules("115/1/1"), { status: 400 });
  assert.equal(query.mock.callCount(), 2);
});
