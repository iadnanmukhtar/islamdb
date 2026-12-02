import assert from "node:assert/strict";
import test from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { pool, settings } = await import("../server/db.js");
const { runEditIndex } = await import("../server/features/search/contentIndex.js");
const { emptyEditScope } = await import("../server/features/search/editScope.js");

test("edit jobs upsert and remove Meilisearch documents before acknowledging the SQL job", async t => {
  const scope = { ...emptyEditScope(), record: ["21", "22"] };
  const statements: string[] = [];
  const writes: {path: string; body: unknown}[] = [];
  let failed = false;
  const conn = {
    async execute(sql: string) {
      statements.push(sql);
      if (sql.includes("GET_LOCK")) return [[{ ok: 1 }]];
      if (sql.startsWith("SELECT scope")) return [[{ scope: JSON.stringify(scope) }]];
      if (sql.includes("sourceId")) return [[{
        sourceId: "21", book: "bukhari", url: "/bukhari:1", title: "Report", corpus: "hadith", original: "Text",
      }]];
      return [[]];
    },
    destroy() {},
  };
  t.mock.method(pool, "getConnection", async () => conn);
  const previous = settings.meilisearch;
  settings.meilisearch = {...previous, host: "http://meili.test", writeKey: "fixture"};
  t.after(() => { settings.meilisearch = previous; });
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    assert.equal(url.hostname, "meili.test");
    if (url.pathname.startsWith("/tasks/")) {
      return Response.json({ uid: Number(url.pathname.split("/").pop()), status: failed ? "failed" : "succeeded" });
    }
    writes.push({ path: url.pathname, body: await request.json() });
    return Response.json({taskUid: writes.length, status: "enqueued"}, {status: 202});
  });
  assert.equal(await runEditIndex("fixture"), true);
  assert.deepEqual(writes.map(write => write.path.split("/").pop()), ["documents", "delete-batch"]);
  assert.deepEqual((writes[0].body as {id: string}[]).map(doc => doc.id), ["record_21"]);
  assert.deepEqual(writes[1].body, ["record_22"]);
  assert.ok(statements.some(sql => sql.startsWith("DELETE FROM islamdb_content_index_jobs")));
  statements.length = 0;
  failed = true;
  assert.equal(await runEditIndex("fixture"), false);
  assert.ok(!statements.some(sql => sql.startsWith("DELETE FROM islamdb_content_index_jobs")));
});

test("Quran suggestions query only the scoped Meilisearch index", async t => {
  const { autocompleteSuggestions } = await import("../server/features/search/searchService.js");
  const previous = settings.meilisearch;
  settings.meilisearch = {...previous, host: "http://meili.test", searchKey: "fixture"};
  t.after(() => { settings.meilisearch = previous; });
  t.mock.method(pool, "execute", async () => [[{
    id: 0, type: "quran", alias: "quran", shortName: "القرآن", shortName_en: "Quran",
  }]]);
  t.mock.method(pool, "query", async () => [[]]);
  const term = "لا تدري لعل الله";
  const request = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    assert.equal(new URL(req.url).hostname, "meili.test");
    const body = await req.json();
    assert.equal(body.matchingStrategy, "all");
    assert.deepEqual(body.filter, ['(corpus = "quran")']);
    return Response.json({hits: [{
      id: "record_21", sourceId: "21", corpus: "quran", book: "quran",
      title: "At-Talaq", original: term, url: "/quran:65:1",
    }]});
  });
  const result = await autocompleteSuggestions(term, { b: "quran" }, true);
  assert.deepEqual(result.map(row => [row.type, row.ref]), [["Ayah", "quran:65:1"]]);
  assert.equal(request.mock.callCount(), 1);
});
