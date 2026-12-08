import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { settings } = await import("../scripts/config.js");
const { startReaderSnapshot } = await import("../server/features/reader/detailIndex.js");
const { sharh } = await import("../server/features/sharh/sharh.js");

test("sharh passage windows share an indexed document and preserve commentary order", async t => {
  const directory = await mkdtemp(join(tmpdir(), "sharh-window-"));
  const previous = settings.publication.stateDir, meili = settings.search.meilisearch;
  settings.publication.stateDir = directory;
  settings.search.meilisearch = {...meili, host:"http://meili.test", writeKey:"fixture"};
  t.after(async () => {
    settings.publication.stateDir = previous;
    settings.search.meilisearch = meili;
    await rm(directory, {recursive:true, force:true});
  });
  const items = [{id:9}, {id:3}, {id:15}];
  const payload = {book:{alias:"work"}, items, context:[], kind:"hadith", choices:[], navigation:{next:"/sharh/work/book:2"}};
  const doc = {revision:await startReaderSnapshot(), saved:Date.now(), tags:[], payload:JSON.stringify(payload)};
  const keys = new Set<string>();
  t.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0]) => {
    keys.add(input instanceof Request ? input.url : String(input));
    return Response.json(doc);
  });
  const read = (size: number, offset: number, explicitLimit = false) =>
    sharh("work", ["book:1"], {size,offset,explicitLimit});
  assert.deepEqual(await read(1,0), {...payload, nextOffset:null});
  assert.deepEqual(await read(1,1,true), {...payload, items:[items[1]], nextOffset:2});
  assert.deepEqual(await read(1,2), {...payload, items:[items[2]], nextOffset:null});
  assert.deepEqual(await read(1,3,true), {...payload, items:[], nextOffset:null});
  assert.equal(keys.size,1);
});
