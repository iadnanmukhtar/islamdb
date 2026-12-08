import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Database } from "@appthreat/sqlite3";
import { cacheCorpus, invalidateCorpusTags } from "../server/http/corpusCache.js";
import { openCorpus } from "../server/http/corpusStore.js";

test("warm reader pages load while a cold page waits for a SQLite writer", async t => {
  const dir = await mkdtemp(join(tmpdir(), "reader-warm-"));
  await cacheCorpus(dir, ["warm"], async () => "cached");
  const lock = new Database(join(dir, "reader.sqlite"));
  t.after(async () => {
    await new Promise<void>((resolve, reject) => lock.close(err => err ? reject(err) : resolve()));
    await rm(dir, { recursive: true, force: true });
  });
  const exec = (sql: string) => new Promise<void>((resolve, reject) =>
    lock.exec(sql, error => error ? reject(error) : resolve()));
  let claimed!: () => void;
  let finish!: () => void;
  const claimedPage = new Promise<void>(resolve => { claimed = resolve; });
  const finishPage = new Promise<void>(resolve => { finish = resolve; });
  const publishing = cacheCorpus(dir, ["publishing"], async () => {
    claimed();
    await finishPage;
    return "ready";
  }, undefined, () => ["page:1"]);
  await claimedPage;
  await exec("BEGIN IMMEDIATE");
  finish();
  const cold = cacheCorpus(dir, ["cold"], async () => "generated");
  try {
    await delay(100);
    const warm = cacheCorpus(dir, ["warm"], async () => assert.fail("unexpected rebuild"));
    assert.equal(await Promise.race([warm, delay(1000, "blocked", { ref: false })]), "cached");
    // Exceed the old SQLite busy timeout on both lease acquisition and publication.
    const moduleUrl = new URL("../server/http/corpusCache.ts", import.meta.url).href;
    const restartedReader = `
      import { cacheCorpus } from ${JSON.stringify(moduleUrl)};
      console.log(await cacheCorpus(process.argv[1], ["warm"], () => { throw Error("unexpected rebuild"); }));
    `;
    const [probe] = await Promise.all([
      promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", restartedReader, dir],
        { timeout: 4000 }),
      delay(5500),
    ]);
    assert.equal(probe.stdout.trim(), "cached");
  } finally {
    await exec("ROLLBACK");
  }
  await Promise.all([cold, publishing]);
  const unexpected = async () => assert.fail("page rebuilt after temporary writer lock");
  assert.equal(await cacheCorpus(dir, ["publishing"], unexpected, undefined, () => ["page:1"]), "ready");
  assert.equal(await cacheCorpus(dir, ["cold"], unexpected), "generated");
});

test("HTML returns and coalesces during publication, and an intervening edit fences the result", async t => {
  const dir = await mkdtemp(join(tmpdir(), "reader-background-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const db = await openCorpus(dir);
  const key = ["html", "/bukhari/1/1"];
  const tags = () => ["page:1"];
  let unlock!: () => void;
  const held = new Promise<void>(resolve => { unlock = resolve; });
  let saved!: () => void;
  const publication = new Promise<void>(resolve => { saved = resolve; });
  let edit!: Promise<void>;
  const read = cacheCorpus(dir, key, async () => {
    void db.transaction(async () => held);
    edit = invalidateCorpusTags(dir, tags());
    return "before edit";
  }, undefined, tags, false, false, undefined, {bytes: Buffer.byteLength, published: saved});
  try {
    assert.equal(await Promise.race([read, delay(1000, "blocked")]), "before edit");
    const shared = cacheCorpus(dir, key, async () => assert.fail("duplicate render"), undefined, tags);
    assert.equal(await Promise.race([shared, delay(1000, "blocked")]), "before edit");
  } finally {
    unlock();
    await read;
    await Promise.all([edit, publication]);
  }
  assert.equal(await cacheCorpus(dir, key, async () => "after edit", undefined, tags), "after edit");
});

test("a full background HTML byte budget makes the next owner wait for publication", async t => {
  const dir = await mkdtemp(join(tmpdir(), "reader-background-budget-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const db = await openCorpus(dir);
  let unlock!: () => void;
  const held = new Promise<void>(resolve => { unlock = resolve; });
  let ready!: () => void;
  const secondClaimed = new Promise<void>(resolve => { ready = resolve; });
  let finish!: () => void;
  const finishSecond = new Promise<void>(resolve => { finish = resolve; });
  const second = cacheCorpus(dir, ["html", "/two"], async () => {
    ready();
    await finishSecond;
    return "second";
  }, undefined, undefined, false, false, undefined, {bytes: Buffer.byteLength});
  await secondClaimed;
  let saved!: () => void;
  const published = new Promise<void>(resolve => { saved = resolve; });
  try {
    const first = cacheCorpus(dir, ["html", "/one"], async () => {
      void db.transaction(async () => held);
      return "first";
    }, undefined, undefined, false, false, undefined, {bytes: () => 16 * 1024 ** 2, published: saved});
    assert.equal(await Promise.race([first, delay(1000, "blocked")]), "first");
    finish();
    assert.equal(await Promise.race([second, delay(50, "waiting")]), "waiting");
  } finally {
    finish();
    unlock();
    await published;
  }
  assert.equal(await second, "second");
});
