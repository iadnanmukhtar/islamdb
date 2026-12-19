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
  t.mock.method(pool, "execute", async (sql: string) => [
    sql.startsWith("SELECT STRAIGHT_JOIN h.id")
      ? [{ sourceId: "1", corpus: "quran", book: "quran", url: "/quran:1:1", original: "Text" }]
      : [],
  ]);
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
