import assert from "node:assert/strict";
import test from "node:test";
import type { Request } from "express";
import notes from "../server/features/quran/qiraat-notes.json" with { type: "json" };

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { quranResource } = await import("../server/features/quran/quran.js");
const { pool } = await import("../server/db.js");
const getPage = (page: string) =>
  quranResource({ path: "/mushaf-qiraat/" + page, query: {} } as Request);

test("every Mushaf page returns its own Qira’at notes and source attribution", async t => {
  t.mock.method(pool, "query", async () => [{}]);
  t.mock.method(pool, "execute", async () => [[]]);
  assert.equal(notes.pages.length, 604);
  for (const [index, entry] of notes.pages.entries()) {
    assert.equal(entry.page, index + 1);
    assert.equal(entry.sourcePage, entry.page + 8);
    assert.ok(entry.farsh.length + entry.usul.length);
    assert.deepEqual(await getPage(String(entry.page)), { meta: notes.meta, ...entry });
  }
});

test("Mushaf Qira’at requires a single valid page number", async () => {
  for (const page of ["0", "605", "1.5", "abc"]) {
    await assert.rejects(getPage(page), { status: 400 });
  }
  for (const page of ["", "1/2"]) {
    await assert.rejects(getPage(page), { status: 404 });
  }
});
