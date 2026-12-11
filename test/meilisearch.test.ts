import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { pool, settings } = await import("../server/db.js");
const { runEditIndex, scheduleEditIndex } = await import("../server/features/search/contentIndex.js");
const { emptyEditScope } = await import("../server/features/search/editScope.js");

test("edit jobs upsert and remove Meilisearch documents before acknowledging the SQL job", async t => {
  const cacheDir = await mkdtemp(join(tmpdir(), "islamdb-edit-test-"));
  const originalDir = settings.publication.stateDir;
  settings.publication.stateDir = cacheDir;
  t.after(async () => {
    settings.publication.stateDir = originalDir;
    await rm(cacheDir, {recursive:true,force:true});
  });
  const scope = { ...emptyEditScope(), record: ["21", "22"] };
  let payload: unknown = scope;
  const statements: string[] = [];
  const writes: {path: string; body: unknown}[] = [];
  let failed = false;
  const conn = {
    async execute(sql: string) {
      statements.push(sql);
      if (sql.includes("GET_LOCK")) return [[{ ok: 1 }]];
      if (sql.startsWith("SELECT scope")) return [[{ scope: JSON.stringify(payload) }]];
      if (sql.includes("sourceId")) return [[{
        sourceId: "21", reportId: "21", book: "bukhari", url: "/bukhari:1", title: "Report", corpus: "hadith", original: "Text",
      }]];
      if (sql.includes("FROM hadiths_grades hg")) return [[{
        hadithId: "21", grade: "صحيح", grade_en: "Sound", shortName: null, shortName_en: null,
      }]];
      return [[]];
    },
    async beginTransaction() {}, async commit() {}, async rollback() {},
    destroy() {},
  };
  t.mock.method(pool, "getConnection", async () => conn);
  const previous = settings.search.meilisearch;
  settings.search.meilisearch = {...previous, host: "http://meili.test", writeKey: "fixture"};
  t.after(() => { settings.search.meilisearch = previous; });
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    assert.equal(url.hostname, "meili.test");
    if (url.pathname.startsWith("/tasks/")) {
      return Response.json({ uid: Number(url.pathname.split("/").pop()), status: failed ? "failed" : "succeeded" });
    }
    writes.push({ path: url.pathname, body: await request.json() });
    return Response.json({taskUid: writes.length, status: "enqueued"}, {status: 202});
  });
  assert.equal(await runEditIndex("fixture"), true);
  assert.deepEqual(writes.map(write => write.path.split("/").pop()), ["documents", "delete-batch"]);
  assert.deepEqual((writes[0].body as {id: string}[]).map(doc => doc.id), ["record_21"]);
  const [report] = writes[0].body as { primaryGrade: {grade_en: string}; reportGrades: {opinions: unknown[]} }[];
  assert.equal(report.primaryGrade.grade_en, "Sound");
  assert.deepEqual(report.reportGrades.opinions, []);
  assert.deepEqual(writes[1].body, ["record_22"]);
  assert.ok(statements.some(sql => sql.startsWith("DELETE FROM islamdb_content_index_jobs")));
  statements.length = 0;
  failed = true;
  assert.equal(await runEditIndex("fixture"), false);
  assert.ok(!statements.some(sql => sql.startsWith("DELETE FROM islamdb_content_index_jobs")));
  // Finishing a translation job must preserve the refreshed page and its siblings.
  failed = false;
  payload = {before: emptyEditScope(), selector: {kind:"sharh",id:"21",bodyOnly:true},cachePublished:1};
  const {cachedReader} = await import("../server/http/readerCache.js");
  const page = () => ({items:[{id:21,parentBook:"bukhari",text_en:"new translation"}]});
  await cachedReader(["translated-page"], async () => page());
  const searchKinds = ["search", "search-results", "suggestions", "autocomplete"];
  for (const kind of searchKinds) await cachedReader([kind, "query"], async () => "before indexing");
  statements.length = writes.length = 0;
  assert.equal(await runEditIndex("translated"), true);
  assert.deepEqual((writes[0].body as {id:string}[]).map(doc => doc.id), ["sharh_21"]);
  assert.equal(writes.length, 1);
  for (const kind of searchKinds)
    assert.equal(await cachedReader([kind, "query"], async () => "updated index"), "updated index");
  assert.ok(!statements.some(sql => /CALL |FROM hadiths_virtual/.test(sql)));
  assert.deepEqual(await cachedReader(["translated-page"], async () => { throw Error("index evicted page"); }), page());

  // A completed scan can change both ends of a relationship, including an empty list.
  let scanPayload = "";
  const { queueSimilarityRefresh } = await import("../server/features/search/contentIndex.js");
  const scanJob = await queueSimilarityRefresh(async (_sql, params) => {
    scanPayload = (params as string[])[1];
    return {} as import("mysql2").ResultSetHeader;
  }, new Set([21, 22, 23]));
  payload = JSON.parse(scanPayload);
  const readSimilar = (id: number, similar: number[]) => cachedReader(["similar-hadith", "example", id],
    async () => ({ parentId: id, similar }));
  for (const id of [21, 22, 23, 24]) await readSimilar(id, []);
  statements.length = writes.length = 0;
  assert.equal(await runEditIndex(scanJob), true);
  assert.equal(writes.length, 0);
  assert.equal(statements.filter(sql => sql.includes("GET_LOCK")).length, 1);
  for (const id of [21, 22, 23]) assert.deepEqual((await readSimilar(id, [42])).similar, [42]);
  assert.deepEqual((await readSimilar(24, [42])).similar, []);

});

test("cache publication survives a lost job acknowledgement and a locked search index", async t => {
  const dir = await mkdtemp(join(tmpdir(), "async-reader-edit-"));
  const previous = settings.publication.stateDir;
  settings.publication.stateDir = dir;
  t.after(async () => { settings.publication.stateDir = previous; await rm(dir, {recursive: true, force: true}); });
  const { cachedReader } = await import("../server/http/readerCache.js");
  const { publishCommittedEdit } = await import("../server/features/search/contentIndex.js");
  const job = "receipt-retry";
  const payload = {selector: {kind: "sharh", id: "21", bodyOnly: true}, cachePublished: 0};
  let failAck = true;
  t.mock.method(pool, "getConnection", async () => ({
    async execute(sql: string, params: unknown[]) {
      if (sql.includes("GET_LOCK")) return [[{ok: Number(params[0] === job)}]];
      if (sql.startsWith("SELECT scope")) return [[{scope: JSON.stringify(payload)}]];
      assert.match(sql, /cachePublished/);
      if (failAck) throw Error("simulated interruption");
      payload.cachePublished = 1;
      return [[]];
    },
    async beginTransaction() {}, async commit() {}, async rollback() {}, release() {}, destroy() {},
  }));
  const read = (id: string, value: string) => cachedReader(["page", id],
    async () => ({id, parentBook: "bukhari", text_en: value}));
  await read("21", "original");
  await read("22", "sibling");
  await assert.rejects(publishCommittedEdit(job), /interruption/);
  assert.equal((await read("21", "edited")).text_en, "edited");
  failAck = false;
  assert.equal(await runEditIndex(job), false);
  assert.equal(payload.cachePublished, 1);
  assert.equal((await read("21", "unexpected rebuild")).text_en, "edited");
  assert.equal((await read("22", "unexpected rebuild")).text_en, "sibling");
});

test("committed edits schedule indexing without waiting for an earlier job", async t => {
  let start!: () => void, release!: () => void, finish!: () => void;
  const firstStarted = new Promise<void>(resolve => { start = resolve; });
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const finished = new Promise<void>(resolve => { finish = resolve; });
  const jobs: string[] = [];
  t.mock.method(pool, "getConnection", async () => ({
    async execute(sql: string, [id]: string[]) {
      if (sql.includes("GET_LOCK")) return [[{ ok: 1 }]];
      assert.match(sql, /SELECT scope/);
      jobs.push(id);
      if (id === "first") {
        start();
        await blocked;
      }
      return [[]];
    },
    async beginTransaction() {}, async commit() {}, async rollback() {},
    destroy() {
      if (jobs.length === 2) finish();
    },
  }));
  scheduleEditIndex("first");
  await firstStarted;
  scheduleEditIndex("second");
  assert.deepEqual(jobs, ["first"]);
  release();
  await finished;
  assert.deepEqual(jobs, ["first", "second"]);
});

test("Quran suggestions query only the scoped Meilisearch index", async t => {
  const { autocompleteSuggestions } = await import("../server/features/search/searchService.js");
  const previous = settings.search.meilisearch;
  settings.search.meilisearch = {...previous, host: "http://meili.test", searchKey: "fixture"};
  t.after(() => { settings.search.meilisearch = previous; });
  t.mock.method(pool, "execute", async () => [[{
    id: 0, type: "quran", alias: "quran", shortName: "القرآن", shortName_en: "Quran",
  }]]);
  t.mock.method(pool, "query", async () => [[]]);
  const term = "لا تدري لعل الله";
  const request = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    assert.equal(new URL(req.url).hostname, "meili.test");
    const body = await req.json();
    assert.equal(body.matchingStrategy, "all");
    assert.equal(body.facets, undefined);
    assert.equal(body.limit, 10);
    assert.deepEqual(body.filter, ['(corpus = "quran")']);
    return Response.json({hits: [{
      id: "record_21", sourceId: "21", corpus: "quran", book: "quran",
      title: "At-Talaq", original: term, url: "/quran:65:1",
    }]});
  });
  const result = await autocompleteSuggestions(term, { b: "quran" }, true);
  assert.deepEqual(result.map(row => [row.type, row.ref]), [["Ayah", "quran:65:1"]]);
  assert.equal(request.mock.callCount(), 1);
});

test("an indexed report with no opinions skips SQL, and a pre-upgrade report uses SQL", async t => {
  const { reportGradeData } = await import("../server/features/hadith/gradeIndex.js");
  const previous = settings.search.meilisearch;
  settings.search.meilisearch = {...previous, host: "http://meili.test", writeKey: "fixture"};
  t.after(() => { settings.search.meilisearch = previous; });

  const directory = await mkdtemp(join(tmpdir(), "grade-edits-"));
  const originalDir = settings.publication.stateDir;
  settings.publication.stateDir = directory;
  t.after(async () => { settings.publication.stateDir = originalDir; await rm(directory, {recursive:true, force:true}); });
  const {publishReaderEdit, forgetReaderEdit, pendingGradeDocuments} = await import("../server/http/readerCache.js");
  const empty = { grades: [], opinions: [], legacy: [] };
  let indexed = true;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const body = await request.json();
    assert.deepEqual(body.ids, ["record_21"]);
    return Response.json({ results: [{id: "record_21", ...(indexed && {reportGrades: empty})}] });
  });
  const sql = t.mock.method(pool, "execute", async (statement: string) => {
    if (statement.includes("FROM hadiths_grades hg"))
      return [[{hadithId: 21, grade: "صحيح", grade_en: "Sound"}]];
    return [[]];
  });
  assert.deepEqual(await reportGradeData("21"), empty);
  assert.equal(sql.mock.callCount(), 0);

  // Overlapping jobs must both finish before an affected document can be read from search.
  await publishReaderEdit("first", undefined, ["record_21", "virtual_7"]);
  await publishReaderEdit("second", undefined, ["record_21"]);
  assert.deepEqual(await pendingGradeDocuments(["record_22", "virtual_7"]), new Set(["virtual_7"]));
  assert.equal((await reportGradeData("21")).legacy[0].grade_en, "Sound");
  await forgetReaderEdit("first");
  assert.deepEqual(await pendingGradeDocuments(["record_21", "virtual_7"]), new Set(["record_21"]));
  await forgetReaderEdit("second");
  assert.deepEqual(await reportGradeData("21"), empty);
  sql.mock.resetCalls();

  indexed = false;
  const result = await reportGradeData("21");
  assert.deepEqual(result.legacy, [{grade: "صحيح", grade_en: "Sound"}]);
  assert.deepEqual(result.opinions, []);
  assert.equal(sql.mock.callCount(), 3);
});

test("indexed reader rows retain SQL order and fall back for an incomplete or stale batch", async t => {
  const { indexedPassageRows } = await import("../server/features/quran/indexedPassages.js");
  const { toDocument } = await import("../server/features/search/searchService.js");
  const previous = settings.search.meilisearch;
  settings.search.meilisearch = {...previous,host:"http://meili.test",writeKey:"fixture"};
  t.after(() => { settings.search.meilisearch = previous; });
  const members = ["17", "3"].map(id => ({id, first:1,last:1,stamp:"version_"+id}));
  const documents = members.map(({id,stamp}) => toDocument("commentary", {
    sourceId:id,corpus:"tafsir",book:"test",url:"/",readerStamp:stamp,reader_id:id,reader_text_ur:"متن",
  })).reverse();
  t.mock.method(globalThis, "fetch", async () => Response.json({results:documents}));
  let sql = 0;
  const read = () => indexedPassageRows("commentary", members, async () => { sql++; return []; });
  assert.deepEqual(await read(), members.map(({id}) => ({id,text_ur:"متن"})));
  assert.equal(sql, 0);
  documents[0].readerStamp = "outdated";
  await read();
  const hydrated = await indexedPassageRows("commentary", members, async missing => {
    assert.deepEqual(missing, ["3"]);
    return [{id:"3", text_ur:"fresh"}];
  });
  assert.deepEqual(hydrated, [{id:"17", text_ur:"متن"}, {id:"3", text_ur:"fresh"}]);
  documents.pop();
  await read();
  assert.equal(sql, 2);
});
