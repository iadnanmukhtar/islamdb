import { CorpusWriterQueue, HtmlClaimQueueFull } from "../server/http/corpusWriterQueue.js";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { CacheClaimTrace } from "../server/http/cacheClaimTrace.js";
import { cacheCorpus, corpusKey, ReaderDisconnectedBeforeClaim } from "../server/http/corpusCache.js";
import { openCorpus } from "../server/http/corpusStore.js";

test("HTML claim tracing separates another owner, the local writer queue and cached reads", async t => {
  const directory = await mkdtemp(join(tmpdir(), "reader-claim-timing-"));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const db = await openCorpus(directory);
  const identity = ["html", "/bukhari/1/1"];
  const key = corpusKey(identity, false);
  await db.write("INSERT INTO corpus(key,revision,owner,until) SELECT ?,generation,'peer',? FROM reader_state",
    [key, Date.now() + 60000]);
  let trace = new CacheClaimTrace();
  async function waitFor(phase: string) {
    const deadline = performance.now() + 3000;
    while (trace.snapshot().phase !== phase) {
      assert.ok(performance.now() < deadline, "Expected phase " + phase);
      await delay(2);
    }
  }
  let builds = 0;
  const read = (address = identity) => cacheCorpus(directory, address, async () => { builds++; return "page"; },
    undefined, undefined, false, false, trace);
  const peerWait = read();
  await waitFor("otherBuilder");
  await db.write("DELETE FROM corpus WHERE key=?", [key]);
  assert.equal(await peerWait, "page");
  assert.ok(trace.snapshot().phaseMs.otherBuilder! >= 80);

  trace = new CacheClaimTrace();
  const cold = ["html", "/bukhari/1/2"];
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const transaction = db.transaction(async () => hold, "trim");
  const pending = read(cold);
  try {
    await waitFor("writerQueue");
    await delay(25);
    const waiting = trace.snapshot();
    assert.ok(waiting.phaseMs.writerQueue! >= 20);
    assert.equal(waiting.writer.claim.ahead, 1);
    assert.equal(waiting.writer.claim.runMs, 0);
    assert.ok(waiting.writer.claim.blockedByMs.trim! >= 20);
  } finally { release(); }
  await transaction;
  assert.equal(await pending, "page");
  const { phaseMs, writer } = trace.snapshot();
  assert.ok(writer.claim.waitMs >= 20);
  assert.ok(writer.claim.blockedByMs.trim! >= 20);
  assert.equal(writer.publish.ahead, 0);
  assert.deepEqual(writer.publish.blockedByMs, {});
  assert.ok(phaseMs.sqliteClaim !== undefined && phaseMs.sqliteRead !== undefined);
  trace = new CacheClaimTrace();
  assert.equal(await read(cold), "page");
  assert.equal(trace.snapshot().phase, "decode");
  assert.deepEqual(trace.snapshot().writer, {});
  assert.equal(builds, 2);
});

test("a disconnected queued HTML claim skips SQLite and leaves the next reader free to build", async t => {
  const directory = await mkdtemp(join(tmpdir(), "reader-abandoned-claim-"));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const db = await openCorpus(directory);
  const identity = ["html", "/riyad"];
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const writer = db.transaction(async () => hold);
  let connected = true;
  const trace = new CacheClaimTrace();
  const abandoned = cacheCorpus(directory, identity, async (): Promise<string> => assert.fail("disconnected render"),
    undefined, undefined, false, false, trace, {bytes: Buffer.byteLength, connected: () => connected});
  try {
    const deadline = performance.now() + 3000;
    while (!trace.snapshot().writer.claim) {
      assert.ok(performance.now() < deadline, "expected a queued claim");
      await delay(2);
    }
    connected = false;
  } finally { release(); }
  await assert.rejects(abandoned, ReaderDisconnectedBeforeClaim);
  await writer;
  assert.equal(await db.read("SELECT owner FROM corpus WHERE key=?", [corpusKey(identity, false)]), undefined);
  assert.equal(await cacheCorpus(directory, identity, async () => "ready"), "ready");
});

test("a full HTML writer queue serves hits and same-key waiters and rejects distinct cold claims", async t => {
  const directory = await mkdtemp(join(tmpdir(), "reader-claim-limit-"));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const db = await openCorpus(directory);
  const read = (name: string, build: () => Promise<string>, trace?: CacheClaimTrace) =>
    cacheCorpus(directory, ["html", name], build, undefined, undefined, false, false, trace);
  const unexpected = async (): Promise<string> => assert.fail("unexpected build");
  await read("warm", async () => "cached");

  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const writer = db.transaction(async () => hold);
  const traces = Array.from({length: 31}, () => new CacheClaimTrace());
  const pages = traces.map((trace, i) => read(String(i), async () => "page " + i, trace));
  let duplicate: Promise<string> | undefined;
  let landing: Promise<string> | undefined;
  const landingTrace = new CacheClaimTrace();
  try {
    const deadline = performance.now() + 3000;
    while (traces.some(trace => !trace.snapshot().writer.claim)) {
      assert.ok(performance.now() < deadline, "expected queued cold claims");
      await delay(2);
    }
    landing = cacheCorpus(directory, ["html", "/quran"], async () => "Quran", undefined, undefined,
      false, false, landingTrace, undefined, {staticSlot: "html:/quran"});
    while (!landingTrace.snapshot().writer.staticClaim) {
      assert.ok(performance.now() < deadline, "static claim should enter its reserved lane");
      await delay(2);
    }
    duplicate = read("0", unexpected);
    await assert.rejects(read("excess", unexpected), HtmlClaimQueueFull);
    assert.equal(await read("warm", unexpected), "cached");
  } finally {
    release();
    await writer;
    await Promise.all(pages);
  }
  assert.equal(await landing, "Quran");
  assert.ok(landingTrace.snapshot().writer.staticPublish);
  assert.equal(await db.read<{layer:string}>("SELECT layer FROM corpus_retention WHERE key=?",
    [corpusKey(["html", "/quran"], false)]).then(row => row?.layer), "static");
  assert.equal(await duplicate, "page 0");
  assert.equal(await read("excess", async () => "recovered"), "recovered");
});


test("static claims and publications take turns with the ordinary backlog", async () => {
  const queue = new CorpusWriterQueue();
  let release!: () => void;
  const blocker = queue.enqueue("trim", () => new Promise<void>(resolve => { release = resolve; }));
  await Promise.resolve();
  const order: string[] = [];
  const jobs = (["claim", "publish", "staticClaim", "staticPublish"] as const).map(operation =>
    queue.enqueue(operation, async () => { order.push(operation); }));
  release();
  await Promise.all([blocker, ...jobs]);
  assert.deepEqual(order, ["staticClaim", "claim", "staticPublish", "publish"]);
});
