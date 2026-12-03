import { randomBytes } from "node:crypto";
import sqlite3 from "sqlite3";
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

  // Larger pages used to skip persistence above the 128 KiB slot size.
  const large = randomBytes(180_000).toString("hex");
  const before = Date.now();
  assert.equal(await cachedReader(["large"], async () => large), large);
  assert.equal(await cachedReader(["large"], async () => "rebuilt"), large);
  const disk = new sqlite3.Database(join(directory, "cache", "reader.sqlite"));
  const expiry = await new Promise<number>((resolve, reject) =>
    disk.get<{until:number}>("SELECT until FROM corpus WHERE length(body)>131072", (err, row) =>
      err ? reject(err) : resolve(row.until)));
  assert.ok(expiry >= before + 72 * 3600_000 && expiry <= Date.now() + 72 * 3600_000);
  await new Promise<void>((resolve, reject) =>
    disk.run("UPDATE corpus SET until=0 WHERE length(body)>131072", err => err ? reject(err) : resolve()));
  assert.equal(await cachedReader(["large"], async () => "expired"), "expired");
  disk.close();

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
