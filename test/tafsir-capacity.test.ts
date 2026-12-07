import assert from "node:assert/strict";
import { test } from "node:test";
process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { settings } = await import("../scripts/config.js");
const { pool, rows } = await import("../server/db.js");
const { queryRequest } = await import("../server/slowQuery.js");
const { indexedPassageRows } = await import("../server/features/quran/indexedPassages.js");
const tafsir = <T>(read: () => T) => queryRequest.run({url:"/quran/tafsir/example",tafsirRead:true},read);

test("tafsir SQL capacity leaves indexed reads and unrelated queries available", async t => {
  const slots = Math.max(1, Math.floor(settings.mysql.connectionLimit / 2));
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  let started = 0;
  t.mock.method(pool, "execute", async (sql:string) => {
    if (sql === "held") { started++; await blocked; }
    if (sql === "failure") throw Error("upstream");
    return [[{id:"fallback"}]];
  });
  const previous = settings.search.meilisearch;
  settings.search.meilisearch = {...previous,host:"http://meili.test",writeKey:"fixture"};
  t.after(() => { settings.search.meilisearch = previous; });
  let fresh = true;
  t.mock.method(globalThis,"fetch",async () => Response.json({results:fresh ? [
    {id:"commentary_7",readerStamp:"r",readerPayload:'{"id":"7"}'},
  ] : []}));
  let enterFallback!: () => void;
  const startedFallback = new Promise<void>(resolve => { enterFallback = resolve; });
  const indexed = () => tafsir(() => indexedPassageRows("commentary",
    [{id:"7",first:1,last:1,stamp:"r"}], () => { enterFallback(); return rows("fallback"); }));
  const active = Array.from({length:slots}, () => tafsir(() => rows("held")));
  try {
    assert.equal(started,slots);
    assert.deepEqual(await indexed(),[{id:"7"}]);
    fresh = false;
    const fallback = indexed();
    await startedFallback;
    const waiting = Array.from({length:slots*4-1}, () => tafsir(() => rows("held")));
    await assert.rejects(tafsir(() => rows("held")), {status:503});
    assert.equal(started,slots);
    assert.deepEqual(await rows("unrelated"),[{id:"fallback"}]);
    release();
    assert.deepEqual(await fallback,[{id:"fallback"}]);
    await Promise.all(waiting);
  } finally {
    release();
    await Promise.all(active);
  }
  await assert.rejects(tafsir(() => rows("failure")), /upstream/);
  assert.deepEqual(await tafsir(() => rows("ok")),[{id:"fallback"}]);
});
