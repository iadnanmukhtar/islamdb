import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

test("API and reader processes can fill separate keys in the same SQLite cache", async t => {
  const dir = await mkdtemp(join(tmpdir(), "reader-writers-"));
  t.after(() => rm(dir, {recursive:true,force:true}));
  const module = new URL("../server/http/corpusCache.ts", import.meta.url).href;
  await Promise.all(["api","reader"].map(async worker => {
    const script = `
      import {cacheCorpus} from ${JSON.stringify(module)};
      const [dir, worker] = process.argv.slice(1);
      let hits = 0;
      for (let pass = 0; pass < 2; pass++) {
        await Promise.all(Array.from({length:240}, (_,i) => cacheCorpus(dir, [worker,i], async () => i,
          result => { if (result === "hit") hits++; })));
      }
      console.log(hits);`;
    const {stdout,stderr} = await promisify(execFile)(process.execPath,
      ["--import","tsx","--input-type=module","-e",script,dir,worker], {timeout:20_000});
    assert.doesNotMatch(stderr, /SQLITE_BUSY/);
    assert.equal(Number(stdout.trim()), 240);
  }));
});

test("finished responses and warm hits can return while eviction is blocked, even at capacity", {timeout: 5000}, async t => {
  const {cacheCorpus} = await import("../server/http/corpusCache.js");
  const {openCorpus} = await import("../server/http/corpusStore.js");
  const directory = await mkdtemp(join(tmpdir(), "reader-capacity-race-"));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const db = await openCorpus(directory);
  const originalRead = db.read.bind(db);
  const events = new EventEmitter();
  let checks = 0;
  t.mock.method(db, "read", async (sql: string, args?: unknown[]) => {
    if (sql.includes(" AS excess")) {
      if (++checks === 1) {
        events.emit("pending");
        await once(events, "released");
      } else events.emit("rechecked");
    }
    return originalRead(sql, args);
  });
  // Use the real admission transaction with a synthetic total in this
  // isolated SQLite file. No multi-gigabyte fixture is needed.
  const capacity = 8 * 1024 ** 3;
  await db.write("UPDATE corpus_usage SET bytes=? WHERE id=1", [capacity - 4096]);
  // A one-off scan at the threshold must leave the resident set alone.
  for (let i = 0; i < 20; i++) {
    assert.equal(await cacheCorpus(directory, ["html", i], async () => i), i);
  }
  assert.equal(checks, 0);
  assert.equal((await db.read<{count:number}>("SELECT count(*) AS count FROM corpus"))?.count, 0);
  const entered = once(events, "pending");
  const first = cacheCorpus(directory, ["html", 1], async () => 1);
  await entered;
  try {
    assert.equal(await first, 1);
    for (let visit = 0; visit < 2; visit++)
      assert.equal(await cacheCorpus(directory, ["reader-v3", 2], async () => 2), 2);
    const unexpected = async () => assert.fail("warm page was rebuilt");
    assert.equal(await cacheCorpus(directory, ["html", 1], unexpected), 1);
    await db.write("UPDATE corpus_usage SET bytes=? WHERE id=1", [capacity]);
    assert.equal(await cacheCorpus(directory, ["html", 3], async () => 3), 3);
    const row = await db.read<{bytes:number;entries:number}>(
      "SELECT bytes,(SELECT count(*) FROM corpus) AS entries FROM corpus_usage WHERE id=1");
    assert.deepEqual(row, {bytes:capacity, entries:2});
  } finally {
    await db.write("UPDATE corpus_usage SET bytes=(SELECT sum(bytes) FROM corpus_layer_usage) WHERE id=1");
    const rechecked = once(events, "rechecked");
    events.emit("released");
    await rechecked;
  }
  assert.equal(await cacheCorpus(directory, ["html", 3], async () => 4), 4);
});

test("a queued writer gets its lock-wait budget when it reaches SQLite", async t => {
  const {openCorpus} = await import("../server/http/corpusStore.js");
  const { Database } = await import("@appthreat/sqlite3");
  const dir = await mkdtemp(join(tmpdir(), "reader-lock-queue-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const store = await openCorpus(dir);
  const peer = new Database(join(dir, "reader.sqlite"));
  const exec = (sql: string) => new Promise<void>((resolve, reject) =>
    peer.exec(sql, error => error ? reject(error) : resolve()));
  await exec("BEGIN IMMEDIATE");
  const clock = performance.now.bind(performance);
  let elapsed = 0;
  t.mock.method(performance, "now", () => clock() + elapsed);
  try {
    // Both writes queue in this turn. Simulate a long wait before either
    // reaches the writer connection, followed by a short real peer lock.
    const results = Promise.allSettled([
      store.write("UPDATE reader_state SET generation=generation+1"),
      store.transaction(write => write("UPDATE reader_state SET generation=generation+1")),
    ]);
    elapsed = 21_000;
    await new Promise(resolve => setTimeout(resolve, 200));
    await exec("COMMIT");
    assert.deepEqual((await results).map(result => result.status), ["fulfilled", "fulfilled"]);
    assert.equal((await store.read("SELECT generation FROM reader_state"))?.generation, 3);
  } finally {
    await new Promise<void>(resolve => peer.close(() => resolve()));
  }
});

test("at capacity a first visit shares its build without a body lease and an edit fences later callers", async t => {
  const {cacheCorpus, invalidateCorpusTags} = await import("../server/http/corpusCache.js");
  const {openCorpus} = await import("../server/http/corpusStore.js");
  const directory = await mkdtemp(join(tmpdir(), "reader-first-visit-"));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const db = await openCorpus(directory);
  await db.write("UPDATE corpus_usage SET bytes=?", [8 * 1024 ** 3 - 1]);
  const events = new EventEmitter();
  const read = (build: () => Promise<string>) => cacheCorpus(directory, ["html", "example"], build,
    phase => events.emit(phase), () => ["item:17"]);
  const started = once(events, "first-visit");
  const first = read(async () => { await once(events, "finish"); return "original"; });
  await started;
  const shared = once(events, "coalesced");
  const duplicate = read(async () => assert.fail("duplicate render"));
  await shared;
  assert.equal((await db.read("SELECT 1 FROM corpus LIMIT 1")), undefined);
  await invalidateCorpusTags(directory, ["item:17"]);
  assert.equal(await read(async () => "edited"), "edited");
  events.emit("finish");
  assert.deepEqual(await Promise.all([first, duplicate]), ["original", "original"]);
  assert.equal(await db.read("SELECT 1 FROM corpus LIMIT 1"), undefined);
});

test("a pressured store reclaims earlier generations while retaining current bodies", async t => {
  const {cacheCorpus, invalidateCorpus} = await import("../server/http/corpusCache.js");
  const {openCorpus} = await import("../server/http/corpusStore.js");
  const directory = await mkdtemp(join(tmpdir(), "reader-obsolete-"));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const db = await openCorpus(directory);
  await cacheCorpus(directory, ["obsolete"], async () => "old");
  await invalidateCorpus(directory);
  await cacheCorpus(directory, ["current"], async () => "current");
  await db.write("UPDATE corpus_usage SET bytes=?", [8 * 1024 ** 3 - 1]);
  await cacheCorpus(directory, ["reader-v3", "new"], async () => "new");
  // Reclamation runs asynchronously beside the ordinary request.
  for (let i=0; i<100 && await db.read("SELECT 1 FROM corpus WHERE revision=1"); i++)
    await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(await db.read("SELECT 1 FROM corpus WHERE revision=1"), undefined);
  assert.equal(await cacheCorpus(directory, ["current"], async () => assert.fail("lost current body")), "current");
});
