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
  await publishReaderEdit("committed-edit", "item:1");
  assert.notDeepEqual(await page(1), first);
  assert.deepEqual(await page(2), sibling);
  assert.notDeepEqual(await page(2, "v2"), sibling);
  assert.deepEqual(await page(2), sibling);
});

test("edit-published imports allow tagged API entries to survive expiry while untracked inputs expire", async t => {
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
  assert.equal((await page("rebuilt")).body, "first");
  assert.equal(await outline("rebuilt"), "rebuilt");
  assert.equal((await mixed("remote", "after")).items[0].text_en, "after");
  assert.equal((await mixed("activity", "after")).items[0].text_en, "after");
  assert.equal((await mixed("local", "after")).items[0].text_en, "before");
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

test("page routes reuse warm API bodies across a canonical reading order change", async t => {
  const { default: express } = await import("express");
  const { readerRoutes } = await import("../server/features/reader/routes.js");
  const { canonicalTocRevision } = await import("../shared/hadith-toc/revision.js");
  const directory = await mkdtemp(join(tmpdir(), "reader-page-versions-"));
  const previous = settings.publication.stateDir;
  settings.publication.stateDir = directory;
  t.after(async () => { settings.publication.stateDir = previous; await rm(directory, {recursive:true, force:true}); });
  const app = express();
  app.use(readerRoutes);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const { once } = await import("node:events");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const examples = [
    ["", "hadith-location-books-hijri-calendar-v7" + (settings.features.canonicalHadith ? "" : "-original-catalog")],
    ["bukhari:1", "hadith-similar-sections-hijri-calendar-v7" + (settings.features.canonicalHadith ? "-canonical-enabled" : "")],
    ["sharh/fath/bukhari:1", "hadith-location-books-hijri-calendar-v7"],
    ["bukhari/canonical/prayer", "hadith-location-books-" + canonicalTocRevision + (settings.features.canonicalHadith ? "-canonical-enabled" : "")],
    ["quran/tafsir/muyassar/quran:1:1", "tafsir-portable-arabic"],
  ];
  for (const [route, version] of examples) {
    const parts = route ? route.split("/") : [];
    const page = {size: parts[1] === "canonical" ? settings.search.itemsPerPage : 25, offset:0};
    await cachedReader(["page", parts, page, undefined], async () => ({route}), version);
    const response: Response = await fetch("http://127.0.0.1:" + address.port + "/pages/" + route);
    if (!settings.features.canonicalHadith && route.includes("/canonical/")) {
      assert.equal(response.status, 404);
      continue;
    }
    assert.equal(response.status, 200, route);
    assert.deepEqual(await response.json(), {route});
  }
});
