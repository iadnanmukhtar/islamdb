import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import express from "express";
import { Database } from "@appthreat/sqlite3";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { pool, settings } = await import("../server/db.js");
const { cachedReader } = await import("../server/http/readerCache.js");
const { default: runtime } = await import("../server/runtime.js");
const { default: likes } = await import("../server/features/community/api/likesRoutes.js");
const { default: auth } = await import("../server/features/account/services/GoogleAuth.js");
const { default: delivery } = await import("../server/features/community/services/NotificationDelivery.js");
const { default: source } = await import("../server/features/community/services/ActivityEmailSource.js");
const { default: utils } = await import("../server/features/reader/services/Utils.js");

test("like, repeat like and unlike refresh only changed reader entries and store the actual count", async t => {
  const dir = await mkdtemp(join(tmpdir(), "reader-likes-"));
  const previous = settings.publication.stateDir;
  settings.publication.stateDir = dir;
  t.after(async () => { settings.publication.stateDir = previous; await rm(dir, { recursive:true, force:true }); });
  const fixture = new Database(":memory:");
  t.after(() => fixture.close());
  const query = (sql: string) => new Promise<any[]>((resolve, reject) => fixture.all(sql, (err, rows) =>
    err ? reject(err) : resolve(rows)));
  await query("CREATE TABLE hadiths(id INTEGER PRIMARY KEY, bookId INTEGER, num TEXT, likes INTEGER, lastfixed TEXT)");
  await query("CREATE TABLE books(id INTEGER PRIMARY KEY, alias TEXT)");
  await query("CREATE TABLE hadiths_likes(id INTEGER PRIMARY KEY, hadithId INTEGER,type TEXT,user_uid TEXT,user_provider TEXT,user_name TEXT,user_email TEXT,ip TEXT,ua TEXT,createdAt TEXT)");
  await query("INSERT INTO books VALUES (1,'example')");
  await query("INSERT INTO hadiths VALUES (1,1,'1',0,NULL),(2,1,'2',0,NULL)");
  t.mock.method(pool, "execute", async () => [[{present:1}]]);
  t.mock.method(runtime, "query", (sql: string) => query(sql.replace(/CURRENT_TIMESTAMP\(\)|NOW\(\)/g, "CURRENT_TIMESTAMP")
    .replace(/(DELETE FROM hadiths_likes[^;]+)LIMIT 1/, "$1")
    .replace("CONCAT(b.alias, ':', h.num)", "(b.alias || ':' || h.num)")));
  t.mock.method(auth, "verifyRequest", async () => ({uid:"test", name:"Test"}));
  t.mock.method(source, "describe", async () => ({subject:"test", url:"http://localhost"}));
  t.mock.method(delivery, "send", async () => ({}));
  t.mock.method(utils, "flushCachedFile", async () => true);
  const flush = t.mock.method(utils, "flushCacheContaining", async () => {});
  const server = express().use(express.json()).use(likes).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  let builds = 0;
  const read = (id: number) => cachedReader(["page", id], async () => {
    builds++;
    const [row] = await query("SELECT id,likes FROM hadiths WHERE id=" + id);
    return {...row, body:"passage"};
  });
  await read(1);
  await read(2);
  for (const [action, count, expectedBuilds] of [["like",1,3], ["like",1,3], ["unlike",0,4]] as const) {
    const res: Response = await fetch("http://127.0.0.1:" + address.port + "/1", {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({action}),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).likes, count);
    assert.equal((await read(1)).likes, count);
    await read(2);
    assert.equal(builds, expectedBuilds);
  }
  assert.equal(flush.mock.callCount(), 2);
});
