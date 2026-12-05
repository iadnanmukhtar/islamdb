import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import sqlite3 from "sqlite3";
import { cacheCorpus } from "../server/http/corpusCache.js";

test("warm reader pages load while a cold page waits for a SQLite writer", async () => {
  const dir = await mkdtemp(join(tmpdir(), "reader-warm-"));
  await cacheCorpus(dir, ["warm"], async () => "cached");
  const lock = new sqlite3.Database(join(dir, "reader.sqlite"));
  const exec = (sql: string) => new Promise<void>((resolve, reject) =>
    lock.exec(sql, error => error ? reject(error) : resolve()));
  await exec("BEGIN IMMEDIATE");
  const cold = cacheCorpus(dir, ["cold"], async () => "generated");
  try {
    await delay(100);
    const warm = cacheCorpus(dir, ["warm"], async () => assert.fail("unexpected rebuild"));
    assert.equal(await Promise.race([warm, delay(1000, "blocked", { ref: false })]), "cached");
  } finally {
    await exec("ROLLBACK");
    await cold;
    await new Promise<void>((resolve, reject) => lock.close(err => err ? reject(err) : resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});
