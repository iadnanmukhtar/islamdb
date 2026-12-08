import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { settings } = await import("../scripts/config.js");
const { indexedHadithPart, startHadithSnapshot } = await import("../server/features/hadith/detailIndex.js");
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
  const doc = { saved: Date.now(), tags: ["item:22", "item:10"], revision: await startHadithSnapshot(),
    payload: JSON.stringify({ similar: [22] }) };
  let available = true;
  t.mock.method(globalThis, "fetch", async () => {
    if (!available) throw Error("Search offline");
    return Response.json(doc);
  });
  const read = () => indexedHadithPart("sample", "1", "similar", async () => ({ similar: [33] }), () => false);
  assert.deepEqual(await read(), { similar: [22] });
  await flushReaderTags(["item:11"]);
  assert.deepEqual(await read(), { similar: [22] });
  await flushReaderTags(["item:22"]);
  assert.deepEqual(await read(), { similar: [33] });
  // A delayed Meili task can publish the old revision after the edit.
  doc.saved = Date.now();
  assert.deepEqual(await read(), { similar: [33] });
  doc.revision = await startHadithSnapshot();
  assert.deepEqual(await read(), { similar: [22] });
  await invalidateReaderCache();
  assert.deepEqual(await read(), { similar: [33] });
  doc.revision = await startHadithSnapshot();
  for (const mode of [{freshReader:true}, {flushKeys:new Set<string>()}, {skipHadithIndex:true}])
    assert.deepEqual(await queryRequest.run({url:null, ...mode}, read), { similar: [33] });
  doc.saved -= corpusLifetime + 1;
  assert.deepEqual(await read(), { similar: [33] });
  doc.saved = Date.now();
  available = false;
  assert.deepEqual(await read(), { similar: [33] });
});
