import assert from "node:assert/strict";
import test from "node:test";

process.env.ISLAMDB_MYSQL_URL = "mysql://test@127.0.0.1/islamdb_test";
process.env.ISLAMDB_SEARCH_INDEX = "islamdb_fixture";
process.env.MEILI_HOST = "http://meili.test";
process.env.MEILI_WRITE_KEY = "fixture";
const { syncSearch } = await import("../scripts/sync-search.js");
const { pool } = await import("../server/db.js");
const { indexName } = await import("../server/features/search/client.js");

test("drop-first requires the configured name, an exclusive lock and a verified staging write", async t => {
  let locked = false, verified = false;
  const deleted: string[] = [];
  const connection = t.mock.method(pool, "getConnection", async () => ({
    query: async (sql: string) => {
      if (sql.includes("GET_LOCK")) return [[{ ok: locked ? "1" : "0" }]];
      if (sql.includes("FROM islamdb_content_index_jobs")) return [[]];
      return [[{ owner: "42" }]];
    },
    destroy() {},
  }));
  t.mock.method(pool, "execute", async (sql: string) => {
    if (sql.startsWith("SELECT STRAIGHT_JOIN h.id"))
      return [[{ sourceId: "1", corpus: "quran", book: "quran", bookOrdinal: "0", url: "/quran:1:1", original: "Text",
        reader_h1: 1, reader_h2: 1, reader_numInChapter: 1, reader_num: "1:1",
        reader_ordinal: 2, passageTocId: 11, passageNum0: 1.001 }]];
    if (sql.includes("FROM toc t") && sql.includes("t.h1 IN")) {
      const opening = { h1: 1, h3: null, start: "1:0", end: "1:7", count: 8, start0: 1, end0: 1.007 };
      const adjacent = { h1: 2, h3: null, start: "2:1", end: "2:286", count: 286, start0: 2.001, end0: 2.286 };
      return [[
        { ...opening, id: 10, level: 1, h2: null, surah_ayahs: 7 },
        { ...opening, id: 11, level: 2, h2: 1, title: null, title_en: "Opening" },
        { ...adjacent, id: 12, level: 1, h2: null, surah_ayahs: 286 },
        { ...adjacent, id: 13, level: 2, h2: 1, title_en: "Next" },
      ]];
    }
    return [[]];
  });
  const args = ["--drop-first", indexName];
  for (const invalid of [["--drop-first"], ["--drop-first", "islamdb_other"], [...args, "--sample"],
    ["--status", ...args], ["--wait-for-edits", "--status"]])
    await assert.rejects(syncSearch(invalid), /Usage/);
  assert.equal(connection.mock.callCount(), 0);
  await assert.rejects(syncSearch(args), /another index operation.*No rebuild started/);
  await assert.rejects(syncSearch(["--wait-for-edits", ...args]), /another index operation/);

  locked = true;
  let stage = "";
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    assert.equal(url.hostname, "meili.test");
    if (url.pathname === "/indexes") stage = (await request.json()).uid;
    if (url.pathname === "/indexes/" + stage + "/documents" && request.method === "POST") {
      const [first] = await request.json();
      assert.equal(first.bookOrdinal, 0);
      assert.equal(first.passage.h2.id, "11");
      assert.equal(first.passage.next, "/quran/2/1");
    }
    if (url.pathname === "/indexes/" + stage + "/settings/ranking-rules")
      return Response.json(["words", "attributeRank", "wordPosition", "exactness"]);
    if (url.pathname === "/indexes/" + stage + "/settings")
      assert.deepEqual((await request.json()).rankingRules,
        ["words", "exactness", "bookOrdinal:asc", "attributeRank", "wordPosition"]);
    if (request.method === "GET") {
      if (url.pathname === "/indexes/" + indexName) return Response.json({ uid: indexName });
      if (url.pathname === "/tasks/1") return Response.json({ uid: 1, status: "succeeded" });
      assert.equal(url.pathname, "/indexes/" + stage + "/documents/record_1");
      return Response.json({ id: verified ? "record_1" : "wrong" });
    }
    if (request.method === "DELETE") {
      deleted.push(url.pathname);
      // Stop before publication and verify cleanup of the disposable build.
      if (url.pathname === "/indexes/" + indexName)
        return Response.json({ message: "test deletion refused", code: "invalid_api_key" }, { status: 403 });
    }
    return Response.json({ taskUid: 1, status: "enqueued" }, { status: 202 });
  });
  await assert.rejects(syncSearch(args), /verify the first staging document/);
  assert.deepEqual(deleted, ["/indexes/" + stage]);
  verified = true;
  deleted.length = 0;
  await assert.rejects(syncSearch(args), /test deletion refused/);
  assert.deepEqual(deleted, ["/indexes/" + indexName, "/indexes/" + stage]);
});

test("status only observes the lock and an opt-in wait follows a confirmed admin writer", async t => {
  const waits: number[] = [];
  const log = t.mock.method(console, "log", () => {});
  t.mock.method(pool, "getConnection", async () => ({
    async query(sql: string, params: unknown[]) {
      if (sql.includes("GET_LOCK")) {
        waits.push(Number(params[1]));
        return [[{ ok: params[1] === 15 ? "1" : "0" }]];
      }
      if (sql.includes("FROM islamdb_content_index_jobs")) {
        assert.deepEqual(params, ["125"]);
        return [[{ id: "abc", kind: "book", item: "100439" }]];
      }
      return [[{ owner: "125" }]];
    },
    release() {}, destroy() {},
  }));
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ message: "stopped after acquisition", code: "invalid_api_key" }, { status: 403 }));
  await syncSearch(["--status"]);
  assert.match(log.mock.calls[0].arguments.join(" "), /admin update book 100439/);
  assert.deepEqual(waits, []);
  await assert.rejects(syncSearch([]), /admin update book 100439.*--wait-for-edits/);
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(syncSearch(["--wait-for-edits"]), /stopped after acquisition/);
  assert.deepEqual(waits, [0, 0, 15]);
  assert.equal(fetch.mock.callCount(), 1);
});

test("a nonempty full build with a Quran source gap is discarded before the swap", async t => {
  t.mock.method(console, "log", () => {});
  let stage = "", cleaned = false;
  t.mock.method(pool, "getConnection", async () => ({
    async query(sql: string) {
      assert.match(sql, /GET_LOCK/);
      return [[{ ok: 1 }]];
    },
    async execute(sql: string, bounds: number[]) {
      if (sql.startsWith("SELECT CAST(content_lastmod")) return [[{ revision: "1" }]];
      assert.match(sql, /FROM hadiths h/);
      assert.deepEqual(bounds, [1, 114]);
      return [[]];
    },
    destroy() {},
  }));
  t.mock.method(pool, "execute", async (sql: string) => [sql.startsWith("SELECT STRAIGHT_JOIN h.id")
    ? [{ sourceId: "1", book: "history", corpus: "sirah", url: "/history:1", original: "Text" }] : []]);
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    assert.equal(url.hostname, "meili.test");
    if (url.pathname === "/tasks/1") return Response.json({ uid: 1, status: "succeeded" });
    if (url.pathname === "/indexes") stage = (await request.json()).uid;
    else assert.ok(stage && url.pathname.startsWith("/indexes/" + stage));
    if (url.pathname.endsWith("/settings/ranking-rules")) return Response.json(["words", "exactness"]);
    if (request.method === "DELETE") cleaned = url.pathname === "/indexes/" + stage;
    return Response.json({ taskUid: 1, status: "enqueued" }, { status: 202 });
  });
  await assert.rejects(syncSearch([]), /Quran source gap or overlap at 1:0/);
  assert.ok(cleaned);
});

test("ordinal migration patches existing identities before enabling book priority", async t => {
  const { syncBookOrdinals } = await import("../scripts/search-ordinals.js");
  t.mock.method(pool, "execute", async () => [[
    { alias: "source", ordinal: "12" }, { alias: "virtual", ordinal: 1 },
    { alias: "irab-al-quran", ordinal: 4 }, { alias: "unranked", ordinal: null },
  ]]);
  const docs = [
    { id: "record_1", book: ["source", "virtual"] },
    { id: "study_jadwal_2_0", book: "Display title" },
    { id: "record_3", book: "virtual", bookOrdinal: 1 },
    { id: "study_4", book: "Other" }, { id: "article_5", book: "community" },
    { id: "intro_6", book: "unranked" },
  ];
  let rules = ["words", "typo", "proximity", "attributeRank", "sort", "wordPosition", "exactness", "bookOrdinal:asc"];
  const calls: unknown[] = [];
  const index = {
    uid: indexName,
    getRankingRules: async () => rules,
    getDocuments: async ({offset}: {offset:number}) => ({results: docs.slice(offset, offset + 2), total: docs.length}),
    updateDocuments: async (patches: unknown, options: unknown) => {
      calls.push(patches, options);
      return {taskUid: 1};
    },
    updateRankingRules: async (next: string[]) => {
      calls.push(next);
      rules = next;
      return {taskUid: 2};
    },
  } as unknown as Parameters<typeof syncBookOrdinals>[0];
  const run = (dry = false) => syncBookOrdinals(index, dry, async task => { calls.push((await task).taskUid); });
  await run(true);
  assert.deepEqual(calls, []);
  await run();
  assert.deepEqual(calls, [
    [{id:"record_1", bookOrdinal:12}, {id:"study_jadwal_2_0", bookOrdinal:4}],
    {skipCreation:true}, 1,
    ["words", "typo", "proximity", "sort", "exactness", "bookOrdinal:asc", "attributeRank", "wordPosition"], 2,
  ]);
  docs[0].bookOrdinal = 12;
  docs[1].bookOrdinal = 4;
  calls.length = 0;
  await run();
  assert.deepEqual(calls, []);
  docs.push({id: "intro_7", book: "missing"});
  await assert.rejects(run(), /Unknown book/);
  assert.deepEqual(calls, []);
});
