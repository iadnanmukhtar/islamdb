import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";
import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";
import type { PoolConnection } from "mysql2/promise";
import type { Document } from "../server/features/search/searchService.js";
import { articleNumber, authoredIntroduction } from "../server/features/search/sources.js";

process.env.ISLAMDB_MYSQL_URL = "mysql://test@127.0.0.1/islamdb_test";
process.env.MEILI_HOST = "http://meili.test";
process.env.MEILI_WRITE_KEY = "fixture";
const { repairPassageIndex, checkPassageIndex } = await import("../server/features/search/passageIntegrity.js");

test("Quran introduction numbers follow the complete authored order even in a partial index batch", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE toc(id INTEGER PRIMARY KEY, bookId INTEGER, level INTEGER, h1 INTEGER, h2 INTEGER,
      ordinal INTEGER, intro TEXT, intro_en TEXT);
    CREATE TABLE hadiths(tocId INTEGER);
    CREATE TABLE hadiths_virtual(tocId INTEGER);
    INSERT INTO toc VALUES
      (1,0,2,0,1,1,NULL,'   '), (2,0,2,0,2,2,'مقدمة',NULL),
      (3,0,2,0,5,4,NULL,'Third'), (4,0,2,0,5,3,NULL,'Second'),
      (5,0,2,0,6,5,NULL,'Numbered report'), (6,0,2,0,7,6,NULL,'After reports'),
      (7,1,2,0,1,1,NULL,'Another book'), (8,1,2,0,4,2,NULL,'Next');
    INSERT INTO hadiths VALUES (5);
  `);
  const batch = db.prepare(`SELECT t.id,${articleNumber} n FROM toc t
    WHERE t.id IN (3,4,5,6,8) AND ${authoredIntroduction} ORDER BY t.id`).all();
  assert.deepEqual(batch.map(r => [r.id, r.n]), [[3, 3], [4, 2], [8, 2]]);
});

function fixture(t: TestContext, target = 113, full = false) {
  // Include a chapter beyond the repair window to exercise ownership checks.
  const verses: { id: number; h1: number; numInChapter: number; num: string }[] = [];
  const toc: { id: number; h1: number; level: number; title_en: string; [key: string]: unknown }[] = [];
  // Authored articles occupy chapter zero, outside the numbered Study outlines.
  if (full) for (const h2 of [1, 2])
    toc.push({ id: 5000 + h2, h1: 0, h2, level: 2, title_en: "Article " + h2 });
  const firstSurah = full ? 1 : Math.max(1, target - 2);
  const lastSurah = full ? 114 : Math.min(target + 2, 114);
  for (let s = firstSurah; s <= lastSurah; s++) {
    const first = s === 1 ? 0 : 1, last = CANONICAL_AYAH_COUNTS[s - 1];
    for (let a = first; a <= last; a++)
      verses.push({ id: s * 1000 + a, h1: s, numInChapter: a, num: s + ":" + a });
    function heading(level: number, h3: number | null, start: number, end: number) {
      toc.push({
        id: s * 10 + level + (h3 || 0), level, h1: s, h2: level === 1 ? null : 1, h3,
        start: s + ":" + start, end: s + ":" + end, count: end - start + 1,
        start0: s + start / 1000, end0: s + end / 1000, surah_ayahs: last,
        title: "عنوان", title_en: "Passage " + s,
      });
    }
    heading(1, null, first, last);
    heading(2, null, first, last);
    heading(3, 1, first, 2);
    heading(3, 2, 3, last);
  }
  let revision = 1;
  const conn = {
    async execute(sql: string, params: (number | string)[]) {
      if (sql.startsWith("SELECT CAST(content_lastmod")) return [[{ revision: String(revision) }]];
      const requested = new Set(params.map(Number));
      const selected = (row: { id: number }) => requested.has(row.id);
      if (sql.includes("BETWEEN ? AND ?")) {
        const rows = sql.includes("FROM hadiths h") ? verses : toc;
        return [rows.filter(row => row.h1 >= Number(params[0]) && row.h1 <= Number(params[1]))];
      }
      if (sql.includes("h.id sourceId")) return [verses.filter(selected).map(v => ({
        sourceId: v.id, book: "quran", corpus: "quran", url: "/quran:" + v.num, original: "النص",
        reader_id: v.id, reader_num: v.num, reader_numInChapter: v.numInChapter,
        reader_h1: v.h1, reader_h2: 1, reader_h3: null, readerStamp: "stamp",
        reader_ordinal: CANONICAL_AYAH_COUNTS.slice(0, v.h1 - 1).reduce((n, count) => n + count, 1) + v.numInChapter,
        passageTocId: v.h1 * 10 + 2, passageNum0: v.id / 1000,
      }))];
      if (sql.includes("t.id sourceId")) return [toc.filter(h => h.level === 2 && selected(h)).map(h => ({
        sourceId: h.id, book: "quran", corpus: "intro",
        url: h.h1 ? "/quran/" + h.h1 + "/1" : "/quran/introduction/" + h.h2,
        title: h.title_en, original: "Introduction",
      }))];
      if (sql.includes("FROM toc t") && sql.includes("t.h1 IN"))
        return [toc.filter(h => params.map(Number).includes(h.h1))];
      if (sql.startsWith("SELECT id,bookId FROM")) {
        const source = sql.includes("FROM hadiths") ? verses : toc;
        return [[...source.map(({ id }) => ({ id, bookId: 0 })), { id: 9000, bookId: 7 }].filter(selected)];
      }
      throw Error("Unexpected SQL " + sql);
    },
  } as unknown as PoolConnection;

  const docs = new Map<string, Document>();
  const writes: string[][] = [], deletes: string[][] = [];
  const mode = { fail: false, ignore: false, truncate: false, concurrentEdit: false, readFault: "" };
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init), url = new URL(req.url);
    assert.equal(url.hostname, "meili.test");
    if (url.pathname.startsWith("/tasks/"))
      return Response.json({ uid: Number(url.pathname.split("/").pop()), status: mode.fail ? "failed" : "succeeded" });
    assert.equal(req.method, "POST");
    const payload = await req.json();
    if (url.pathname.endsWith("/documents/fetch")) {
      const { ids, filter, offset = 0, limit } = payload;
      if (ids) assert.deepEqual(filter, []);
      else assert.equal(filter, 'book = "quran" OR corpus = "quran"');
      const rows = [...docs.values()].filter(doc => ids ? ids.includes(doc.id) :
        doc.book === "quran" || doc.corpus === "quran");
      if (ids && mode.readFault === "omit alias" && ids.includes("duplicate"))
        rows.splice(rows.findIndex(doc => doc.id === "duplicate"), 1);
      if (!ids && mode.readFault === "omit verse") rows.shift();
      const start = !ids && mode.readFault === "repeat page" ? 0 : offset;
      const results = !ids && mode.truncate ? [] : rows.slice(start, start + (ids || full ? limit : 7));
      if (ids && mode.readFault === "repeat id") results[1] = results[0];
      if (ids && mode.readFault === "wrong id") results[0] = { ...results[0], id: "unrequested" };
      if (ids && mode.readFault === "wrong url") results[0] = { ...results[0], url: "/quran:1:1" };
      if (!ids && mode.readFault === "wrong scope") results[0] = { ...results[0], book: "other", corpus: "hadith" };
      return Response.json({ results, total: rows.length + (offset && mode.readFault === "moving total" ? 1 : 0) });
    }
    if (url.pathname.endsWith("/documents/delete-batch")) {
      deletes.push(payload);
      if (!mode.ignore && !mode.fail) for (const id of payload) docs.delete(id);
    } else {
      assert.ok(url.pathname.endsWith("/documents"));
      if (mode.concurrentEdit) revision++;
      writes.push(payload.map((doc: Document) => doc.id));
      if (!mode.ignore && !mode.fail) for (const doc of payload) docs.set(doc.id, doc);
    }
    return Response.json({ taskUid: writes.length + deletes.length, status: "enqueued" }, { status: 202 });
  });
  const repair = (previous: string[] = []) => repairPassageIndex(conn, target, previous);
  return { conn, verses, docs, writes, deletes, repair, mode };
}

test("repair only drifted Quran records, neighboring links and eligible introductions, preserving other owners", async t => {
  const { conn, docs, writes, deletes, repair } = fixture(t);
  await repair();
  assert.equal(docs.size, 4 + 5 + 6 + 3);
  const original = structuredClone(docs);
  const before = docs.get("record_112004")!, after = docs.get("record_114001")!;
  assert.equal(before.passage!.next, "/quran/113/1");
  assert.equal(after.passage!.previous, "/quran/113/1");
  assert.equal(docs.get("record_114006")!.passage!.next, null);
  before.passage!.next = null;
  after.passage!.previous = "/quran/111/1";
  docs.get("record_113001")!.passage!.h3!.title = "قديم";
  docs.get("record_113002")!.url = "/quran:90:1";
  docs.delete("record_113003");
  const intro = docs.get("intro_1132")!;
  intro.original = "Old text";
  docs.set("duplicate", { ...before, id: "duplicate" });
  docs.set("record_999999", { ...after, id: "record_999999", sourceId: "999999" });
  docs.set("intro_9999", { ...intro, id: "intro_9999", sourceId: "9999", url: "/obsolete" });
  docs.set("old_alias", { ...intro, id: "old_alias", sourceId: "9999", url: "/obsolete" });
  docs.set("intro_1131", { ...intro, id: "intro_1131", sourceId: "1131" });
  // Even a stale URL in the edited window cannot justify deleting another owner's record.
  const outside = { ...before, id: "record_9000", sourceId: "9000" };
  docs.set(outside.id, outside);
  const other = { ...intro, id: "intro_1112", sourceId: "1112", url: "/quran/111/1" };
  docs.set(other.id, other);
  writes.length = 0;
  const preview = await checkPassageIndex(conn, 112, 114, ["9999", "1112"], false);
  assert.deepEqual({ ...preview, remove: preview.remove.sort() }, {
    expected: 18, records: 15, intros: 3, missing: 1, changed: 5, applied: false,
    remove: ["duplicate", "intro_1131", "intro_9999", "old_alias", "record_999999"],
  });
  assert.deepEqual([writes, deletes], [[], []]);
  await repair(["9999", "1112"]);
  assert.deepEqual(writes.flat().sort(), [
    "intro_1132", "record_112004", "record_113001", "record_113002", "record_113003", "record_114001",
  ]);
  assert.deepEqual(deletes.flat().sort(), preview.remove);
  assert.deepEqual(docs, original.set(outside.id, outside).set(other.id, other));
  writes.length = deletes.length = 0;
  await repair(["9999", "1112"]);
  assert.deepEqual([writes, deletes], [[], []]);
});

test("a distant surah's records falsely claiming this window are restored and verified by SQL identity", async t => {
  const { conn, docs, repair, mode, writes, deletes } = fixture(t, 112);
  await checkPassageIndex(conn, 111, 114, [], true);
  const original = structuredClone(docs);
  const verse = docs.get("record_114001")!, intro = docs.get("intro_1142")!;
  verse.url = "/quran:112:1";
  verse.passage!.previous = null;
  intro.url = "/quran/113/1";
  intro.sourceId = "1132";
  const bySource = docs.get("record_114002")!;
  bySource.sourceId = "111002";
  writes.length = 0;
  mode.ignore = true;
  await assert.rejects(repair(), /3 missing or changed/);
  mode.ignore = false;
  writes.length = 0;
  await repair();
  assert.deepEqual(writes.flat().sort(), ["intro_1142", "record_114001", "record_114002"]);
  assert.deepEqual(deletes, []);
  assert.deepEqual(docs, original);
  writes.length = 0;
  await repair();
  assert.deepEqual(writes, []);
});

test("a stale corpus cannot hide an ayah copy or cause deletion of another SQL owner's document", async t => {
  const { docs, repair, writes, deletes } = fixture(t);
  await repair();
  const original = structuredClone(docs);
  const verse = docs.get("record_113002")!;
  const wrongCorpus = { ...verse, corpus: "hadith" };
  docs.set("duplicate", { ...wrongCorpus, id: "duplicate" });
  docs.set("record_999999", { ...wrongCorpus, id: "record_999999", sourceId: "999999" });
  const otherOwner = { ...wrongCorpus, id: "record_9000", sourceId: "9000" };
  const otherNamespace = { ...wrongCorpus, id: "commentary_1111" };
  docs.set(otherOwner.id, otherOwner);
  docs.set(otherNamespace.id, otherNamespace);
  writes.length = 0;
  await repair();
  assert.deepEqual(writes, []);
  assert.deepEqual(deletes.flat().sort(), ["duplicate", "record_999999"]);
  assert.deepEqual(docs, original.set(otherOwner.id, otherOwner).set(otherNamespace.id, otherNamespace));
});

test("identity pages and per-ID reads must agree before acknowledging a Quran index repair", async t => {
  const { repair, docs, writes, deletes, mode } = fixture(t);
  await repair();
  writes.length = 0;
  const original = structuredClone(docs);
  const verse = docs.get("record_113001")!;
  docs.set("duplicate", { ...verse, id: "duplicate", book: "wrong" });
  for (const fault of ["repeat page", "moving total", "repeat id", "wrong id", "wrong url", "wrong scope", "omit alias", "omit verse"]) {
    mode.readFault = fault;
    await assert.rejects(repair(), /Quran index (identity|document)/, fault);
  }
  assert.deepEqual([writes, deletes], [[], []]);
  mode.readFault = "";
  await repair();
  assert.deepEqual(deletes, [["duplicate"]]);
  assert.deepEqual(docs, original);
});

test("full builds repair only staging and recheck a concurrent passage edit before swapping", async t => {
  const { conn, docs, deletes } = fixture(t, 113, true);
  const { syncSearch } = await import("../scripts/sync-search.js");
  const { indexName } = await import("../server/features/search/client.js");
  const { pool } = await import("../server/db.js");
  const events: string[] = [];
  t.mock.method(pool, "query", async (sql: string) => {
    assert.match(sql, /CREATE TABLE IF NOT EXISTS quran_qiraat_edits/);
    return [[]];
  });
  t.mock.method(console, "log", () => {});
  t.mock.method(pool, "getConnection", async () => ({
    async query(sql: string) {
      assert.match(sql, /GET_LOCK/);
      events.push("generation");
      return [[{ ok: 1 }]];
    },
    async execute(sql: string, args: string[]) {
      if (sql.includes("GET_LOCK")) {
        events.push("articles");
        docs.get("record_112004")!.passage!.next = null;
        return [[{ ok: 1 }]];
      }
      if (sql.endsWith("FOR SHARE")) {
        events.push("revision");
        return [[{ revision: "2" }]];
      }
      if (sql.startsWith("SELECT h.id,h.h1")) events.push("check");
      return conn.execute(sql, args);
    },
    async beginTransaction() { events.push("begin"); },
    async commit() { events.push("commit"); },
    async rollback() { events.push("rollback"); },
    destroy() { events.push("release"); },
  }));
  // A successful task returned an incomplete staging index with orphaned records.
  docs.set("duplicate", { id: "duplicate", book: "quran", corpus: "quran", url: "/obsolete" } as Document);
  docs.set("intro_9999", {
    id: "intro_9999", sourceId: "9999", book: "quran", corpus: "intro", url: "/obsolete",
  } as Document);
  docs.set("intro_5002", {
    id: "intro_5002", sourceId: "5002", book: "quran", corpus: "intro", url: "/quran/1/introduction",
  } as Document);
  t.mock.method(pool, "execute", async (sql: string, args: number[]) => [sql.includes("FROM quran_qiraat_rules")
    ? Array.from({ length: args[2] - args[1] + 1 }, (_, i) => ({ ayah: args[1] + i, readings: [] }))
    : sql.startsWith("SELECT STRAIGHT_JOIN h.id")
    ? [{ sourceId: "1", book: "history", corpus: "sirah", url: "/history:1", original: "Text" }] : []]);
  const documents = globalThis.fetch;
  let stage = "", wrongMarker = false;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init), path = new URL(request.url).pathname;
    if (path === "/indexes") stage = (await request.json()).uid;
    else if (path === "/indexes/" + indexName) return Response.json({ uid: indexName });
    else if (path === "/indexes/" + stage + "/settings/ranking-rules") return Response.json(["words", "attribute"]);
    else if (path === "/swap-indexes") {
      events.push("swap");
      assert.deepEqual((await request.json())[0].indexes, [indexName, stage]);
      assert.equal([...docs.values()].filter(doc => doc.corpus === "quran").length, 6237);
      assert.equal(docs.get("intro_5001")?.url, "/quran/1/introduction");
      assert.equal(docs.get("intro_5002")?.url, "/quran/2/introduction");
      assert.equal(docs.get("record_112004")!.passage!.next, "/quran/113/1");
      assert.equal(docs.get("record_114001")!.passage!.previous, "/quran/113/1");
    } else if (path.startsWith("/indexes/" + indexName + "/documents/generation_")) {
      if (request.method === "GET") {
        events.push("live marker");
        return Response.json({ id: wrongMarker ? "other-generation" : path.split("/").pop() });
      }
    } else if (path === "/indexes/" + stage && request.method === "DELETE") {
      events.push("cleanup");
    } else if (path.startsWith("/tasks/") || path.startsWith("/indexes/" + stage + "/documents")) {
      return documents(request);
    } else assert.ok(stage && path.startsWith("/indexes/" + stage));
    return Response.json({ taskUid: 1, status: "enqueued" }, { status: 202 });
  });
  await syncSearch([]);
  assert.deepEqual(events, ["generation", "check", "articles", "begin", "revision", "check",
    "swap", "live marker", "commit", "cleanup", "release"]);
  assert.deepEqual(deletes.flat().sort(), ["duplicate", "intro_9999"]);
  wrongMarker = true;
  events.length = 0;
  await assert.rejects(syncSearch([]), /generation marker/);
  assert.deepEqual(events.slice(-4), ["swap", "live marker", "rollback", "release"]);
});

test("failed tasks, silent writes, surviving duplicates and truncated scans keep the job retryable", async t => {
  const { docs, repair, mode } = fixture(t, 114);
  mode.fail = true;
  await assert.rejects(repair(), /repair failed/);
  mode.fail = false;
  mode.ignore = true;
  await assert.rejects(repair(), /verification failed/);
  mode.ignore = false;
  await repair();
  docs.set("duplicate", { ...docs.get("record_114001")!, id: "duplicate" });
  mode.ignore = true;
  await assert.rejects(repair(), /1 extra/);
  mode.ignore = false;
  mode.truncate = true;
  await assert.rejects(repair(), /incomplete.*scan/i);
  mode.truncate = false;
  await repair();
  assert.equal(docs.has("duplicate"), false);
});

test("the passage job survives a busy rebuild and failed readback until recovery verifies both neighbors", async t => {
  const { conn, docs, writes, mode } = fixture(t);
  const { pool, settings } = await import("../server/db.js");
  const { queueEditIndex, runEditIndex } = await import("../server/features/search/contentIndex.js");
  const { emptyEditScope } = await import("../server/features/search/editScope.js");
  const state = await mkdtemp(join(tmpdir(), "passage-job-"));
  const previous = settings.publication.stateDir;
  settings.publication.stateDir = state;
  t.after(async () => {
    settings.publication.stateDir = previous;
    await rm(state, { recursive: true, force: true });
  });
  const jobs = new Map<string, string>();
  let busy = true;
  const worker = {
    async beginTransaction() {}, async commit() {}, async rollback() {}, destroy() {},
    async execute(sql: string, args: string[]) {
      const [id] = args;
      if (sql.includes("GET_LOCK")) return [[{ ok: Number(jobs.has(id) || !busy) }]];
      if (sql.startsWith("SELECT scope")) return [jobs.has(id) ? [{ scope: jobs.get(id) }] : []];
      if (sql.startsWith("INSERT INTO islamdb_content_index_jobs")) jobs.set(id, args[1]);
      else if (sql.startsWith("DELETE FROM islamdb_content_index_jobs")) jobs.delete(id);
      else if (!sql.startsWith("UPDATE islamdb_content_index_jobs SET created")) return conn.execute(sql, args);
      return [[]];
    },
  } as unknown as PoolConnection;
  t.mock.method(pool, "getConnection", async () => worker);
  const errors = t.mock.method(console, "error", () => {});
  const id = await queueEditIndex(worker, emptyEditScope(), { kind: "quranPassages", id: "113" }, true);
  assert.equal(await runEditIndex(id), false);
  assert.ok(jobs.has(id));
  assert.equal(writes.length, 0);
  assert.equal(errors.mock.callCount(), 0);
  busy = false;
  mode.ignore = true;
  assert.equal(await runEditIndex(id), false);
  assert.ok(jobs.has(id));
  assert.ok(writes.length > 0);
  assert.match(errors.mock.calls[0].arguments[0], /Quran index verification failed/);
  mode.ignore = false;
  mode.concurrentEdit = true;
  assert.equal(await runEditIndex(id), false);
  assert.ok(jobs.has(id));
  assert.match(errors.mock.calls[1].arguments[0], /changed during index verification/);
  mode.concurrentEdit = false;
  assert.equal(await runEditIndex(id), true);
  assert.equal(docs.get("record_112004")!.passage!.next, "/quran/113/1");
  assert.equal(docs.get("record_114001")!.passage!.previous, "/quran/113/1");
  assert.equal(jobs.size, 0);
});

test("reject SQL gaps and overlaps before writing, and include the invocation in batched repairs", async t => {
  const { verses, writes, docs, repair } = fixture(t, 1);
  const [missing] = verses.splice(1, 1);
  await assert.rejects(repair(), /gap or overlap at 1:1/);
  verses.splice(1, 0, missing, missing);
  await assert.rejects(repair(), /gap or overlap at 1:2/);
  assert.equal(writes.length, 0);
  verses.splice(2, 1);
  await repair();
  assert.equal(docs.get("record_1000")!.url, "/quran:1:0");
  assert.equal(docs.get("record_1000")!.passage!.previous, null);
  assert.equal(docs.size, 8 + 286 + 2);
  assert.ok(writes.length > 1 && writes.every(batch => batch.length <= 200));
});
