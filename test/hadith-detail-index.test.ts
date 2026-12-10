import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { settings } = await import("../scripts/config.js");
const { indexedReaderPart, startReaderSnapshot } = await import("../server/features/reader/detailIndex.js");
const { flushReaderTags, invalidateReaderCache } = await import("../server/http/readerCache.js");
const { corpusLifetime } = await import("../server/http/corpusCache.js");
const { queryRequest } = await import("../server/slowQuery.js");

test("hadith documents honor edits, in-flight invalidation, expiry and authoritative reads", async t => {
  const previous = settings.publication.stateDir, meili = settings.search.meilisearch;
  const directory = await mkdtemp(join(tmpdir(), "hadith-detail-index-"));
  settings.publication.stateDir = directory;
  settings.search.meilisearch = { ...meili, host: "http://meili.test", writeKey: "fixture" };
  t.after(async () => {
    settings.publication.stateDir = previous;
    settings.search.meilisearch = meili;
    await rm(directory, { recursive: true, force: true });
  });
  const doc = { saved: Date.now(), tags: ["item:22", "item:10"], revision: await startReaderSnapshot(),
    payload: JSON.stringify({ similar: [22] }) };
  let available = true;
  t.mock.method(globalThis, "fetch", async () => {
    if (!available) throw Error("Search offline");
    return Response.json(doc);
  });
  const read = () => indexedReaderPart("sample", "1", "similar", async () => ({ similar: [33] }), () => false);
  assert.deepEqual(await read(), { similar: [22] });
  await flushReaderTags(["item:11"]);
  assert.deepEqual(await read(), { similar: [22] });
  await flushReaderTags(["item:22"]);
  assert.deepEqual(await read(), { similar: [33] });
  // A delayed Meili task can publish the old revision after the edit.
  doc.saved = Date.now();
  assert.deepEqual(await read(), { similar: [33] });
  doc.revision = await startReaderSnapshot();
  assert.deepEqual(await read(), { similar: [22] });
  await invalidateReaderCache();
  assert.deepEqual(await read(), { similar: [33] });
  doc.revision = await startReaderSnapshot();
  for (const mode of [{freshReader:true}, {flushKeys:new Set<string>()}, {skipReaderIndex:true}])
    assert.deepEqual(await queryRequest.run({url:null, ...mode}, read), { similar: [33] });
  doc.saved -= corpusLifetime + 1;
  assert.deepEqual(await read(), { similar: [33] });
  doc.saved = Date.now();
  available = false;
  assert.deepEqual(await read(), { similar: [33] });
});

test("concurrent card misses share SQL within one revision and retry failed builds", async t => {
  const directory = await mkdtemp(join(tmpdir(), "hadith-cold-build-"));
  const previous = settings.publication.stateDir, meili = settings.search.meilisearch;
  settings.publication.stateDir = directory;
  settings.search.meilisearch = { ...meili, host: "http://meili.test", writeKey: "fixture" };
  t.after(async () => {
    settings.publication.stateDir = previous;
    settings.search.meilisearch = meili;
    await rm(directory, {recursive:true, force:true});
  });

  const total = 24;
  let finishLookups!: () => void;
  const allLookups = new Promise<void>(resolve => { finishLookups = resolve; });
  let probes = 0;
  t.mock.method(globalThis, "fetch", async () => {
    if (++probes === total) finishLookups();
    return Response.json({saved:0});
  });
  let release!: (value: string) => void;
  const blocked = new Promise<string>(resolve => { release = resolve; });
  let loads = 0;
  const read = (load: () => Promise<string>) => indexedReaderPart("sample", "7", "similar", load, () => false);
  const until = Date.now() + 10_000;
  const contexts = Array.from({length:total}, () => ({url:null, indexedUntil: undefined as number | undefined}));
  const burst = contexts.map(context => queryRequest.run(context, () => read(() => {
    queryRequest.getStore()!.indexedUntil = until;
    loads++;
    return blocked;
  })));
  await allLookups;
  await flushReaderTags(["item:7"]);
  assert.equal(await read(async () => "edited"), "edited");
  release("original");
  assert.deepEqual(await Promise.all(burst), Array(total).fill("original"));
  assert.equal(loads, 1);
  assert.ok(contexts.every(context => context.indexedUntil === until));
  await assert.rejects(read(async () => { throw Error("database unavailable"); }), /database unavailable/);
  assert.equal(await read(async () => "recovered"), "recovered");
});

test("batch projections retain request order, query only misses and reject pre-edit rows", async t => {
  const { indexedReaderRows } = await import("../server/features/reader/detailIndex.js");
  const directory = await mkdtemp(join(tmpdir(), "reader-row-index-"));
  const previous = settings.publication.stateDir, meili = settings.search.meilisearch;
  settings.publication.stateDir = directory;
  settings.search.meilisearch = {...meili, host:"http://meili.test", writeKey:"fixture"};
  t.after(async () => {
    settings.publication.stateDir = previous;
    settings.search.meilisearch = meili;
    await rm(directory, {recursive:true, force:true});
  });
  const stamp = await startReaderSnapshot();
  const queries: string[][] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const {ids} = await request.json() as {ids:string[]};
    return Response.json({results:[{id:ids[0], revision:stamp, saved:Date.now(), payload:JSON.stringify({id:"5"})}]});
  });
  const lookup = () => indexedReaderRows("example", ["5","8","5"], async missing => {
    queries.push(missing);
    return [];
  }, (row: {id:string}) => row.id);
  assert.deepEqual(await lookup(), [{id:"5"}]);
  await flushReaderTags(["item:7"]);
  assert.deepEqual(await lookup(), []);
  assert.deepEqual(queries,[["8"],["5","8"]]);
});

test("cold reader parts return before their shared background indexing task", {timeout: 8000}, async t => {
  const directory = await mkdtemp(join(tmpdir(), "reader-write-batch-"));
  const previous = settings.publication.stateDir, meili = settings.search.meilisearch;
  settings.publication.stateDir = directory;
  settings.search.meilisearch = {...meili, host:"http://meili.test", writeKey:"fixture"};
  t.after(async () => {
    settings.publication.stateDir = previous;
    settings.search.meilisearch = meili;
    await rm(directory, {recursive:true, force:true});
  });

  const batches: string[][] = [];
  let complete!: () => void;
  const indexed = new Promise<void>(resolve => { complete = resolve; });
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname;
    if (path.endsWith("/settings")) return Response.json({taskUid:1});
    if (path.endsWith("/documents")) {
      const docs = await request.json() as {payload:string}[];
      batches.push(docs.map(doc => JSON.parse(doc.payload).num));
      return Response.json({taskUid:2});
    }
    if (path.includes("/tasks/")) {
      if (path.endsWith("/2")) complete();
      return Response.json({status:"succeeded"});
    }
    return Response.json({saved:0});
  });
  const numbers = ["101", "102", "103"];
  const result = await Promise.all(numbers.map(num =>
    indexedReaderPart("sample", num, "detail", async () => ({num}))));
  assert.deepEqual(result, numbers.map(num => ({num})));
  await indexed;
  assert.deepEqual(batches.map(batch => batch.sort()), [numbers]);
});
