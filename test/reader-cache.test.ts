import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { settings } from "../scripts/config.js";
import { cachedReader, cachedSharhSequence, invalidateReaderCache } from "../server/http/readerCache.js";

test("reader cache shares builds, retries failures and fences builds spanning an edit", async t => {
  const directory = await mkdtemp(join(tmpdir(), "islamdb-reader-"));
  settings.publication.stateDir = directory;
  t.after(() => rm(directory, {recursive:true,force:true}));
  let builds = 0;
  const read = () => cachedReader(["outline", 1], async () => ++builds);
  assert.deepEqual(await Promise.all([read(),read(),read()]), [1,1,1]);
  await invalidateReaderCache();
  assert.equal(await read(), 2);
  await assert.rejects(cachedReader(["failure"], async () => { throw Error("unavailable"); }));
  assert.equal(await cachedReader(["failure"], async () => "retry"), "retry");

  let sequenceBuilds = 0;
  const sequence = (id: number) => cachedSharhSequence(id, async () => ++sequenceBuilds);
  assert.deepEqual(await Promise.all([sequence(7), sequence(7)]), [1, 1]);
  assert.equal(await sequence(8), 2);
  assert.equal(await sequence(7), 1);
  await invalidateReaderCache();
  assert.equal(await sequence(7), 3);

  let markStarted!: () => void, finish!: (value: string) => void;
  const started = new Promise<void>(resolve => { markStarted = resolve; });
  const release = new Promise<string>(resolve => { finish = resolve; });
  const old = cachedReader(["revision"], () => { markStarted(); return release; });
  await started;
  await invalidateReaderCache();
  assert.equal(await cachedReader(["revision"], async () => "edited"), "edited");
  finish("old");
  await old;
  assert.equal(await cachedReader(["revision"], async () => "unexpected rebuild"), "edited");
});
