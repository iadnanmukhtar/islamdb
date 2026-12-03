import assert from "node:assert/strict";
import { test } from "node:test";
process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { settings } = await import("../scripts/config.js");
const { buildTafsirPage } = await import("../server/features/quran/tafsirCapacity.js");

test("cold tafsir requests queue within a bound and release slots after failures", async () => {
  const slots = Math.max(1, Math.floor(settings.mysql.connectionLimit / 2));
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  let started = 0;
  const requests = Array.from({length: slots * 5}, () => buildTafsirPage(async () => {
    started++;
    await blocked;
  }));
  assert.equal(started, slots);
  await assert.rejects(buildTafsirPage(async () => {}), {status:503});
  release();
  await Promise.all(requests);
  assert.equal(started, slots * 5);
  await assert.rejects(buildTafsirPage(async () => { throw Error("upstream failed"); }));
  assert.equal(await buildTafsirPage(async () => "ready"), "ready");
});
