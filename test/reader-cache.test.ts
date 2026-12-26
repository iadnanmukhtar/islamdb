import { randomBytes } from "node:crypto";
import { Database } from "@appthreat/sqlite3";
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
  const disk = new Database(join(directory, "cache", "reader.sqlite"));
  const expiry = await new Promise<number>((resolve, reject) =>
    disk.get<{until:number}>("SELECT until FROM corpus WHERE length(body)>131072", (err, row) =>
      err ? reject(err) : resolve(row.until)));
  assert.ok(expiry >= before + 3 * 3600_000 && expiry <= Date.now() + 3 * 3600_000);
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

test("a changed HTML build at capacity preserves warm API pages across processes and a scoped edit", async t => {
  const { cacheCorpus, trimCorpusToCapacity } = await import("../server/http/corpusCache.js");
  const { openCorpus } = await import("../server/http/corpusStore.js");
  const { publishReaderEdit } = await import("../server/http/readerCache.js");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const directory = await mkdtemp(join(tmpdir(), "reader-budget-"));
  const previous = settings.publication.stateDir;
  settings.publication.stateDir = directory;
  t.after(async () => { settings.publication.stateDir = previous; await rm(directory, {recursive:true, force:true}); });
  const cacheDir = join(directory, "cache");
  const db = await openCorpus(cacheDir);
  const page = (id: number, version?: string) => cachedReader(["page", id],
    async () => ({id, body: randomBytes(256).toString("hex")}), version);
  const first = await page(1), sibling = await page(2);
  const html = (build: string, path: number) => cacheCorpus(cacheDir, ["html", build, path],
    async () => ({html:"<html>" + randomBytes(256).toString("hex") + "</html>", headers:{}}),
    undefined, () => ["item:" + path]);
  await html("before", 1);
  const limit = (await db.read<{bytes:number}>("SELECT bytes FROM corpus_usage WHERE id=1"))!.bytes;
  // API data is borrowing space above its minimum reservation. Simulate
  // pre-upgrade bodies whose layer has never been observed by this release.
  assert.ok(limit < 2 * (await db.read<{bytes:number}>("SELECT bytes FROM corpus_layer_usage WHERE layer='api'"))!.bytes);
  await db.write("DELETE FROM corpus_retention");
  for (let path = 1; path <= 8; path++) {
    await html("after", path);
    await trimCorpusToCapacity(db, limit, "html");
  }
  const usage = await db.read<{total:number; tracked:number}>(`SELECT bytes AS total,
    (SELECT SUM(bytes) FROM corpus_layer_usage) AS tracked FROM corpus_usage WHERE id=1`);
  assert.ok(usage && usage.total <= limit && usage.total === usage.tracked);
  // A new API process must serve both first requests from the persisted store.
  const restarted = `
    import {settings} from "./scripts/config.ts";
    import {cachedReader} from "./server/http/readerCache.ts";
    settings.publication.stateDir = process.argv[1];
    for (const id of [1,2]) console.log(JSON.stringify(await cachedReader(["page", id],
      async () => { throw Error("cold API after reader build"); })));
  `;
  const {stdout} = await promisify(execFile)(process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", restarted, directory]);
  assert.deepEqual(stdout.trim().split("\n").map(line => JSON.parse(line)), [first, sibling]);
  await publishReaderEdit("committed-edit", ["item:1"]);
  assert.notDeepEqual(await page(1), first);
  assert.deepEqual(await page(2), sibling);
  assert.notDeepEqual(await page(2, "v2"), sibling);
  assert.deepEqual(await page(2), sibling);
});

test("temporary API entries expire even when imports publish source edits", async t => {
  const { openCorpus } = await import("../server/http/corpusStore.js");
  const directory = await mkdtemp(join(tmpdir(), "reader-imports-"));
  const {stateDir, readerImportsPublishEdits} = settings.publication;
  settings.publication.stateDir = directory;
  settings.publication.readerImportsPublishEdits = true;
  t.after(async () => {
    Object.assign(settings.publication, {stateDir, readerImportsPublishEdits});
    await rm(directory, {recursive:true, force:true});
  });
  const db = await openCorpus(join(directory, "cache"));
  const page = (text: string) => cachedReader(["page", 1], async () => ({id:1, body:text}));
  const outline = (text: string) => cachedReader(["outline", 1], async () => text);
  const mixed = (kind: string, text: string) => cachedReader(["page", kind], async () => ({
    book: { type:"tafsir", source:kind === "remote" ? "remote" : "local" },
    tafsirReader: true,
    items: [{ id:42, ayahFrom:143, ayahTo:143, text_en:text }],
    verses: [{ id:1, body:"verse", ...(kind === "activity" ? {commented:2} : {}) }],
  }));
  await mixed("remote", "before");
  await mixed("activity", "before");
  await mixed("local", "before");
  await page("first");
  await outline("first");
  await db.write("UPDATE corpus SET until=0 WHERE owner IS NULL");
  assert.equal((await page("rebuilt")).body, "rebuilt");
  assert.equal(await outline("rebuilt"), "rebuilt");
  assert.equal((await mixed("remote", "after")).items[0].text_en, "after");
  assert.equal((await mixed("activity", "after")).items[0].text_en, "after");
  assert.equal((await mixed("local", "after")).items[0].text_en, "after");
  await invalidateReaderCache("item:1");
  assert.equal((await page("edited")).body, "edited");
  await mixed("local", "after verse edit");
  await invalidateReaderCache("commentary:42");
  assert.equal((await mixed("local", "edited commentary")).items[0].text_en, "edited commentary");
  settings.publication.readerImportsPublishEdits = false;
  await db.write("UPDATE corpus SET until=0 WHERE owner IS NULL");
  assert.equal((await page("external import")).body, "external import");
});

test("API fills reclaim borrowed HTML space and expired API data yields to fresh HTML", async t => {
  const { cacheCorpus, corpusKey, trimCorpusToCapacity } = await import("../server/http/corpusCache.js");
  const { openCorpus } = await import("../server/http/corpusStore.js");
  const dir = await mkdtemp(join(tmpdir(), "reader-borrowed-budget-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const db = await openCorpus(dir);
  const api = ["reader-v3", "page", 1], html = ["html", "build", 1];
  const payload = async () => randomBytes(256).toString("hex");
  const value = await cacheCorpus(dir, api, payload);
  await cacheCorpus(dir, html, payload);
  await cacheCorpus(dir, ["html", "build", 2], payload);
  const total = async () => (await db.read<{bytes:number}>("SELECT bytes FROM corpus_usage WHERE id=1"))!.bytes;
  await trimCorpusToCapacity(db, await total() - 1, "api");
  assert.equal(await cacheCorpus(dir, api, async () => assert.fail("evicted API below its reserve")), value);
  await db.write("UPDATE corpus SET until=0 WHERE key=?", [corpusKey(api, false)]);
  const fresh = await cacheCorpus(dir, ["html", "build", 3], payload);
  await trimCorpusToCapacity(db, await total() - 1, "html");
  assert.equal(await db.read("SELECT 1 FROM corpus WHERE key=?", [corpusKey(api, false)]), undefined);
  assert.equal(await cacheCorpus(dir, ["html", "build", 3], async () => assert.fail("evicted fresh HTML")), fresh);
});

test("a full legacy cache gives new HTML room across repeated API and HTML fills", async t => {
  const { cacheCorpus, trimCorpusToCapacity } = await import("../server/http/corpusCache.js");
  const { openCorpus } = await import("../server/http/corpusStore.js");
  const directory = await mkdtemp(join(tmpdir(), "reader-legacy-pressure-"));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const db = await openCorpus(directory);
  const warm = (key: unknown[]) => cacheCorpus(directory, key, async () => assert.fail("unexpected miss for " + key));
  const fill = (key: unknown[], bytes: number) => cacheCorpus(directory, key, async () => {
    const text = randomBytes(bytes).toString("base64");
    return key[0] === "html" ? {html:"<html>" + text + "</html>", headers:{}} : text;
  });
  for (let id = 0; id < 96; id++) await fill(["reader-v3", id], 256);
  for (let id = 0; id < 80; id++) await fill(["html", "previous", id], 512);
  const limit = (await db.read<{bytes:number}>("SELECT bytes FROM corpus_usage WHERE id=1"))!.bytes;
  await db.write("DELETE FROM corpus_retention");
  for (let id = 0; id < 8; id++) {
    await fill(["html", "current", id], 3072);
    await fill(["reader-v3", "current", id], 256);
    await trimCorpusToCapacity(db, limit, id % 2 ? "api" : "html");
    assert.ok((await db.read<{bytes:number}>("SELECT bytes FROM corpus_usage WHERE id=1"))!.bytes <= limit);
  }
  for (let id = 0; id < 8; id++) await warm(["html", "current", id]);
  for (let id = 0; id < 96; id++) await warm(["reader-v3", id]);
});

test("conditional public responses reuse validators only for a current complete representation", async t => {
  const { sendCachedReader } = await import("../server/http/readerCache.js");
  const { queryRequest } = await import("../server/slowQuery.js");
  const { openCorpus } = await import("../server/http/corpusStore.js");
  const { default: express } = await import("express");
  const { once } = await import("node:events");
  const dir = await mkdtemp(join(tmpdir(), "reader-validator-"));
  const previous = settings.publication.stateDir;
  settings.publication.stateDir = dir;
  t.after(async () => { settings.publication.stateDir = previous; await rm(dir, {recursive:true, force:true}); });

  let body = "original";
  const build = async () => ({id:17, body});
  // This row predates validator storage and must stay warm on upgrade.
  await cachedReader(["example"], build);
  const app = express();
  app.get("/", (req,res) => queryRequest.run({url:"/", freshReader:req.get("x-fresh") === "1"},
    () => sendCachedReader(res, ["example"], build)));
  app.get("/search", (_req,res) => sendCachedReader(res, ["search-results", "query"], build));
  const listener = app.listen(0, "127.0.0.1");
  await once(listener, "listening");
  t.after(() => { listener.closeAllConnections(); listener.close(); });
  const address = listener.address();
  assert.ok(address && typeof address !== "string");
  const searchUrl = "http://127.0.0.1:" + address.port + "/search";
  const search = await fetch(searchUrl);
  assert.equal(search.headers.get("cache-control"), "private, no-cache");
  const validated = await fetch(searchUrl, { headers: { "if-none-match": search.headers.get("etag")!, "cache-control": "max-age=0" } });
  assert.equal(validated.status, 304);
  assert.equal(validated.headers.get("cache-control"), "private, no-cache");
  const get = (etag?: string, extra: Record<string,string> = {}, signal?: AbortSignal) => fetch("http://127.0.0.1:" + address.port, {
    signal, headers: { ...(etag && {"if-none-match":etag}), "cache-control":"max-age=0", ...extra },
  });
  const db = await openCorpus(join(dir, "cache"));
  let releaseWriter!: () => void;
  const hold = new Promise<void>(resolve => { releaseWriter = resolve; });
  const writer = db.transaction(async () => hold);
  // An older warm response must arrive before the writer can backfill its validator.
  const first = await get(undefined, {}, AbortSignal.timeout(2000)).finally(releaseWriter);
  await writer;
  await db.write("SELECT 1");
  assert.equal(first.headers.get("server-timing"), "reader-hit");
  assert.equal(first.headers.get("cache-control"), "private, max-age=3600, must-revalidate");
  const etag = first.headers.get("etag")!;
  const same = await get('"other", W/' + etag);
  assert.equal(same.status, 304);
  assert.equal(same.headers.get("etag"), etag);
  assert.equal(same.headers.get("server-timing"), "reader-validated");
  assert.equal(await same.text(), "");
  body = "edited";
  assert.equal((await (await get(etag, {"x-fresh":"1"})).json()).body, body);
  await invalidateReaderCache("item:17");
  const edited = await get(etag);
  assert.equal(edited.status, 200);
  assert.equal((await edited.json()).body, body);
  const editedTag = edited.headers.get("etag")!;
  assert.notEqual(editedTag, etag);
  assert.equal((await get(editedTag)).status, 304);
  await invalidateReaderCache();
  body = "new generation";
  const next = await get(editedTag);
  assert.equal((await next.json()).body, body);
  await db.write("UPDATE corpus SET until=0");
  body = "expired";
  assert.equal((await (await get(next.headers.get("etag")!)).json()).body, body);
});

test("static slots survive expiry and LRU pressure, replace old versions and follow edit fences and daily rotation", async t => {
  const {cacheCorpus, corpusKey, invalidateCorpusTags, trimCorpusToCapacity} = await import("../server/http/corpusCache.js");
  const {openCorpus} = await import("../server/http/corpusStore.js");
  const {sunnahDay} = await import("../shared/sunnah-day.js");
  const directory = await mkdtemp(join(tmpdir(), "reader-static-"));
  t.after(() => rm(directory, {recursive:true, force:true}));
  const db = await openCorpus(directory);
  const build = () => Promise.resolve("published");
  const fail = () => Promise.reject(Error("unexpected build"));
  const read = (key:string, slot:string, fn=build) => cacheCorpus(directory, [key], fn, undefined,
    () => ["item:17"], false, undefined, undefined, {staticSlot:slot});
  await read("toc-v1", "contents");
  await db.write("UPDATE corpus SET until=0");
  await cacheCorpus(directory, ["bounded"], build);
  await trimCorpusToCapacity(db, 0, "api");
  assert.equal(await read("toc-v1", "contents", fail), "published");
  assert.equal(await db.read("SELECT 1 FROM corpus WHERE key=?", [corpusKey(["bounded"], false)]), undefined);
  await read("toc-v2", "contents");
  assert.equal(await db.read("SELECT 1 FROM corpus WHERE key=?", [corpusKey(["toc-v1"], true)]), undefined);
  await invalidateCorpusTags(directory, ["item:17"]);
  assert.equal(await read("toc-v2", "contents", async () => "edited"), "edited");
  const day = sunnahDay();
  const select = (day: number) => cacheCorpus(directory, ["daily", day], build, undefined, undefined,
    false, undefined, undefined, {staticSlot:"sunnah-day", scheduledDay:day});
  await select(day);
  await select(day - 1);
  const slot = await db.read<{key:string}>("SELECT key FROM corpus_static_slots WHERE slot='sunnah-day'");
  assert.equal(slot?.key, corpusKey(["daily", day], false));
});

test("bounded cache evicts the least recently read entry ahead of a reused older entry", async t => {
  const {cacheCorpus, corpusKey, trimCorpusToCapacity} = await import("../server/http/corpusCache.js");
  const {openCorpus} = await import("../server/http/corpusStore.js");
  const dir = await mkdtemp(join(tmpdir(), "reader-recency-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const db = await openCorpus(dir);
  for (const name of ["first","second"]) await cacheCorpus(dir, [name], async () => name);
  await db.write("UPDATE corpus_retention SET saved=1 WHERE key=?", [corpusKey(["first"], false)]);
  await db.write("UPDATE corpus_retention SET saved=2 WHERE key=?", [corpusKey(["second"], false)]);
  assert.equal(await cacheCorpus(dir, ["first"], async () => "unexpected"), "first");
  const usage = await db.read<{bytes:number}>("SELECT bytes FROM corpus_usage WHERE id=1");
  await trimCorpusToCapacity(db, usage!.bytes - 1, "api");
  assert.equal(await db.read("SELECT 1 FROM corpus WHERE key=?", [corpusKey(["second"], false)]), undefined);
  assert.equal(await cacheCorpus(dir, ["first"], async () => "unexpected"), "first");
});


test("JSON assigns Study and share pagination, shell data, article lists and temporary content", async () => {
  const {readerContent} = await import("../shared/reader-content.js");
  const {contentBucket, readerCachePolicy, serverLifetime} = await import("../shared/reader-cache-policy.js");
  const page = (path: string, size = 25, offset = 0) => readerContent(["page", path.split("/"), {size,offset}]);
  assert.equal(page("quran:2:1", 100), "quran.ayah");
  assert.equal(page("quran:2:1-286", 100, 200), "quran.passage");
  assert.equal(page("quran/en-saheeh-intl/quran:2:1-5", 100), "quran.ayah_translation");
  assert.equal(page("quran/en-khattab/quran:2:1-5", 100), "else");
  assert.equal(page("quran/another-work/quran:2:1"), "else");
  assert.equal(page("bukhari:1"), "else");
  assert.equal(readerContent(["blog-archive", 10]), "else");
  assert.equal(readerCachePolicy.assignments["community.blog"].count, 10);
  assert.equal(readerCachePolicy.assignments["community.articles_latest"].count, 10);
  assert.equal(contentBucket(readerContent(["shell", "menu"])), "static");
  assert.equal(contentBucket("account_control"), "dynamic");
  assert.equal(contentBucket(readerContent(["sunnah-day", 1])), "daily");
  assert.equal(serverLifetime("else"), 3 * 3600_000);
});


test("source edits invalidate derived reader responses and unconstrained heading variants stay temporary", async () => {
  const {readerContent} = await import("../shared/reader-content.js");
  const {contentEditTags, readerResponseTags} = await import("../shared/reader-body-tags.js");
  assert.equal(readerContent(["hadith-outline", "bukhari", "children"]), "table_of_contents");
  assert.equal(readerContent(["canonical-reader-outline", "bukhari", "unrecognized"]), "else");
  assert.ok(readerResponseTags("/reader/quran/script/warsh?refs=1:1", {}).includes("quran:scripts"));
  for (const path of ["/reader/sharh/work/outline?book=bukhari", "/pages/sharh/work"]) {
    const dependencies = readerResponseTags(path, {});
    for (const source of ["headingSharh:7", "sharh:8"])
      assert.ok(contentEditTags([source]).some(tag => dependencies.includes(tag)));
    assert.ok(!contentEditTags(["item:7"]).some(tag => dependencies.includes(tag)));
  }
  assert.deepEqual(readerResponseTags("/sunnah", {id:"42"}), ["virtual:42", "reader:content-edit"]);
  assert.deepEqual(readerResponseTags("/library/articles", {articles: []}), ["community:articles"]);
  assert.deepEqual(readerResponseTags("/blog/archive/cards?offset=0", {items: []}), ["community:articles"]);
  assert.deepEqual(readerResponseTags("/pages/books?type=hadith", {items: []}), ["reader:content-edit"]);
  assert.deepEqual(readerResponseTags("/reader/shell/menu", []), []);
});


test("temporary SQLite hits carry their source expiry into a new reader request", async t => {
  const {queryRequest} = await import("../server/slowQuery.js");
  const previous = settings.publication.stateDir;
  const directory = await mkdtemp(join(tmpdir(), "reader-expiry-"));
  settings.publication.stateDir = directory;
  t.after(async () => {
    settings.publication.stateDir = previous;
    await rm(directory, {recursive:true, force:true});
  });
  const until = Date.now() + 30_000;
  await queryRequest.run({url:null, indexedUntil:until}, () => cachedReader(["tafsir-members", 1, 2], async () => []));
  const later = {url:null, indexedUntil:undefined as number | undefined};
  await queryRequest.run(later, () => cachedReader(["tafsir-members", 1, 2], async () => assert.fail("expected a hit")));
  assert.equal(later.indexedUntil, until);
});

test("page navigation can finish while the cache writer is congested before or after loading the page", async t => {
  const { openCorpus } = await import("../server/http/corpusStore.js");
  const { setTimeout: delay } = await import("node:timers/promises");
  const directory = await mkdtemp(join(tmpdir(), "reader-page-backlog-"));
  const previous = settings.publication.stateDir;
  settings.publication.stateDir = directory;
  t.after(async () => {
    settings.publication.stateDir = previous;
    await rm(directory, { recursive: true, force: true });
  });
  const db = await openCorpus(join(directory, "cache"));
  const heading = ["page", ["riyad", "8", "45"], { size: 50, offset: 0 }, undefined];
  const search = ["search-results", { q: "أشهر الحرم", b: "riyad" }, { size: 50, offset: 0 }];
  let unlock!: () => void;
  const hold = new Promise<void>(resolve => { unlock = resolve; });
  let pendingWrites: Promise<unknown> = Promise.resolve();
  let loaded!: () => void;
  const congested = new Promise<void>(resolve => { loaded = resolve; });
  // Occupy the writer after the page has its claim, then queue enough work
  // to reproduce an unrelated cold navigation arriving during publication.
  const first = cachedReader(heading, async () => {
    pendingWrites = Promise.all([db.transaction(() => hold),
      ...Array.from({length: 32}, () => db.write("SELECT 1"))]);
    loaded();
    return "ready page";
  });
  const timeout = () => delay(1500, "timed out", {ref:false});
  try {
    await congested;
    assert.equal(await Promise.race([first, timeout()]), "ready page");
    assert.equal(await Promise.race([cachedReader(search, async () => "fresh results"), timeout()]), "fresh results");
    assert.equal(await Promise.race([cachedReader(heading, async () => assert.fail("duplicate page build")), timeout()]), "ready page");
  } finally {
    unlock();
    await pendingWrites;
    await first;
  }
  await db.write("SELECT 1");
  assert.equal(await cachedReader(heading, async () => assert.fail("lost page")), "ready page");
  assert.equal(await cachedReader(search, async () => "current results"), "current results");
  assert.equal(await cachedReader(search, async () => assert.fail("lost search")), "current results");
});

test("a page flush refreshes only its traced keys and shared rows, preserving unrelated introductions and searches", async t => {
  const {flushReaderTags, traceReaderKeys} = await import("../server/http/readerCache.js");
  const {bookIdentity} = await import("../server/features/library/books.js");
  const {flushContentTags} = await import("../shared/reader-body-tags.js");
  const dir = await mkdtemp(join(tmpdir(), "reader-flush-"));
  const previous = settings.publication.stateDir;
  settings.publication.stateDir = dir;
  t.after(async () => { settings.publication.stateDir = previous; await rm(dir, {recursive:true, force:true}); });

  const book = bookIdentity("hisn");
  const outline = ["hadith-outline", "hisn"];
  const intro = {id: 7, intro: "Text"};
  const read = (identity: unknown[], version: number, payload = {}) =>
    cachedReader(identity, async () => ({version, ...payload}));
  const unrelated = [bookIdentity("bukhari"), ["catalog-rows"], ["search", "other"], ["tafsir-introductions", 5]];
  for (const key of [book, outline, ...unrelated]) await read(key, 1);
  await read(["shared"], 1, intro);
  const keys = new Set<string>();
  traceReaderKeys(keys, book);
  traceReaderKeys(keys, outline);
  await flushReaderTags([
    ...Array.from(keys, key => "key:" + key),
    ...flushContentTags("/pages/hisn", {introduction: intro}),
  ]);
  for (const key of [book, outline, ["shared"]]) assert.equal((await read(key, 2)).version, 2);
  for (const key of unrelated) assert.equal((await read(key, 2)).version, 1);
});

test("search responses stay with their index in a shared cache", async t => {
  const directory = await mkdtemp(join(tmpdir(), "islamdb-search-cache-"));
  const original = settings.publication.stateDir;
  const meili = settings.search.meilisearch;
  const index = meili.index;
  settings.publication.stateDir = directory;
  t.after(async () => {
    settings.publication.stateDir = original;
    meili.index = index;
    await rm(directory, {recursive:true, force:true});
  });
  for (const kind of ["search-results", "search", "suggestions", "autocomplete"]) {
    const read = (n: number) => cachedReader([kind, {q:"لام الجحود", b:"study-grammar"}], async () => n);
    meili.index = index;
    assert.equal(await read(0), 0);
    meili.index = index + "_sample";
    assert.equal(await read(6), 6);
    meili.index = index;
    assert.equal(await read(7), 0);
  }
});
