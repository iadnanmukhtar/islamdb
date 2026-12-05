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

test("a cache fill during a pending capacity check schedules another budget read", async t => {
  const {cacheCorpus} = await import("../server/http/corpusCache.js");
  const {openCorpus} = await import("../server/http/corpusStore.js");
  const directory = await mkdtemp(join(tmpdir(), "reader-capacity-race-"));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const db = await openCorpus(directory);
  const originalRead = db.read.bind(db);
  const events = new EventEmitter();
  let checks = 0;
  t.mock.method(db, "read", async (sql: string, args?: unknown[]) => {
    const row = await originalRead(sql, args);
    if (sql.includes(" AS excess") && ++checks === 1) {
      events.emit("pending");
      await once(events, "released");
    }
    return row;
  });
  const first = cacheCorpus(directory, ["html", 1], async () => 1);
  await once(events, "pending");
  const originalTransaction = db.transaction.bind(db);
  t.mock.method(db, "transaction", async (work: Parameters<typeof db.transaction>[0]) => {
    const result = await originalTransaction(work);
    events.emit("committed");
    return result;
  });
  const second = cacheCorpus(directory, ["reader-v3", 2], async () => 2);
  await once(events, "committed");
  // Let the publisher register its trim before the older snapshot is released.
  await new Promise<void>(resolve => setImmediate(resolve));
  events.emit("released");
  assert.deepEqual(await Promise.all([first, second]), [1, 2]);
  assert.equal(checks, 2);
});
