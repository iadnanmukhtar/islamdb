import assert from "node:assert/strict";
import test from "node:test";

process.env.ISLAMDB_MYSQL_URL = "mysql://fixture@127.0.0.1:1/islamdb_test";
const { editExplanation } = await import("../server/features/sharh/services/explanationEditing.js");
const { default: runtime } = await import("../server/runtime.js");
const { pool } = await import("../server/db.js");
const { default: headingSharh } = await import("../server/features/sharh/services/HadithHeadingSharh.js");
const { default: metadata } = await import("../server/features/hadith/services/HdithMetadata.js");
const { default: books } = await import("../server/features/sharh/services/SharhBooks.js");

for (const kind of ["hadith", "heading"] as const) {
  test(`${kind} explanation rejects a stale order and rolls back an unassigned new entry`, async t => {
    const table = kind === "hadith" ? "hdith_hadith_sharh" : "hdith_toc_sharh";
    const writes: string[] = [];
    t.mock.method(headingSharh, "ensureSchema", async () => {});
    t.mock.method(metadata, "ensureEditableColumns", async () => {});
    t.mock.method(runtime, "query", async (sql: string) => {
      if (sql.includes("ORDER BY COALESCE(ordinal")) return [{id: 7}, {id: 8}];
      if (sql.includes("MIN(source_entry_id)")) return [{source_entry_id: -4}];
      if (sql.includes("MAX(ordinal)")) return [{ordinal: 3}];
      if (sql.includes("FROM hdith_sharh_sources")) return [{id: 17}];
      if (/FROM (hadiths|toc t)\b/.test(sql)) return [{id: 23, book_id: 1, alias: "bukhari"}];
      throw Error("Unexpected fixture query: " + sql);
    });
    t.mock.method(pool, "query", async (sql: string) => {
      writes.push(sql);
      return [{insertId: 93}];
    });
    t.mock.method(books, "assignEntryBook", async (...[source, id, selection]: Parameters<typeof books.assignEntryBook>) => {
      assert.deepEqual([source, id, selection], [kind, 93, {title: "شرح", title_en: "Commentary", bookId: 7}]);
      throw Error("Fixture assignment failure");
    });
    await assert.rejects(editExplanation(kind, "23", "reorder", {code: 0, message: "", value: "8,8"}, {}, "fixture"), /Invalid .*order/);
    assert.equal(writes.length, 0);
    await assert.rejects(editExplanation(kind, "23", "add", {code: 0, message: "", value: "شرح"}, {sharhBookId: 7, pairedSharhTitle: "Commentary"}, "fixture"), /Fixture assignment failure/);
    assert.equal(writes.length, 3);
    assert.equal(writes[0].includes("title=VALUES(title)"), kind === "hadith");
    assert.ok(writes[1].includes("INSERT INTO " + table));
    assert.equal(writes[2], `DELETE FROM ${table} WHERE id=93`);
  });
}

test("Sharh revisions repair English citations before checking new link targets", async t => {
  const { default: revision } = await import("../server/features/reader/services/ContentRevision.js");
  const { default: axios } = await import("axios");
  const text = "شرح";
  const text_en = "[Baqarah 2:255](https://quran.islamunlocked.com/quran/2/255)";
  t.mock.method(runtime, "query", async () => [{ id: 7, text }]);
  t.mock.method(axios, "post", async () => ({
    data: { choices: [{ message: { content: JSON.stringify({ text, text_en }) } }] },
  }));
  for (const kind of ["hdith_sharh", "hdith_toc_sharh"] as const) {
    const { fields } = await revision.prepare(kind, 7, { model: "fixture" });
    assert.deepEqual(fields, { text, text_en: "[Baqarah 2:255](https://quran.islamunlocked.com/quran:2:255)" });
  }
});
