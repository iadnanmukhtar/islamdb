import { canonicalTest } from "./canonicalFixture.js";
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
  const placements = [
    { hadithId: 21, id: 7, book: "riyad", num: "1", title: "Riyad 1", note: "نصّ\nثان", note_en: "Original" },
    { hadithId: 21, id: 8, book: "riyad", num: "264b", title: "Riyad 264b", note: null, note_en: "" },
    { hadithId: 21, id: 9, book: "nawawi40", num: "1-2", title: "Nawawi 1-2", note: "شرح", note_en: null },
  ];
  let previousOwner = "21", original = "Text", grade = "Sound";
  const conn = {
    async execute(sql: string) {
      statements.push(sql);
      if (sql.includes("GET_LOCK")) return [[{ ok: 1 }]];
      if (sql.startsWith("SELECT scope")) return [[{ scope: JSON.stringify(payload) }]];
      if (sql.includes("SELECT DISTINCT bookId,hadithId")) return [[{ bookId: 8, hadithId: 21 }]];
      if (sql.includes("FROM hadiths_virtual v JOIN books vb") && !sql.includes("sourceId"))
        return [placements];
      if (sql.includes("sourceId")) return [[{
        sourceId: "21", reportId: "21", book: "bukhari", bookOrdinal: "101", url: "/bukhari:1", title: "Report", corpus: "hadith", original,
      }]];
      if (sql.includes("FROM hadiths_grades hg")) return [[{
        hadithId: "21", grade: "صحيح", grade_en: grade, shortName: null, shortName_en: null,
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
    if (url.pathname.endsWith("/documents/fetch")) {
      assert.equal((await request.json()).filter, 'virtualReferences.id IN ["7"]');
      return Response.json({ results: [{ sourceId: previousOwner }], total: 1 });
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

  // A virtual note edit rewrites its owner once and still refreshes the reader snapshot.
  const { default: snapshots } = await import("../server/features/hadith/services/VirtualHadithSnapshot.js");
  const refreshed = t.mock.method(snapshots, "refreshBook", async () => {});
  payload = {before: emptyEditScope(), selector: {kind:"virtual",id:"7",bodyOnly:true},cachePublished:1};
  statements.length = writes.length = 0;
  placements[0].note_en = "Revised";
  assert.equal(await runEditIndex("note"), true);
  assert.equal(writes.length, 1);
  const [updated] = writes[0].body as import("../server/features/search/searchService.js").Document[];
  assert.equal(updated.bookOrdinal, 101);
  assert.equal(updated.id, "record_21");
  assert.deepEqual(updated.references, ["bukhari:1", "riyad:1", "riyad:264b", "nawawi40:1-2"]);
  assert.deepEqual(updated.virtualReferences!.map(entry => entry.notes), [
    { ar: "نصّ\nثان", en: "Revised" }, { ar: null, en: "" }, { ar: "شرح", en: null },
  ]);
  assert.doesNotMatch(updated.virtualText!.riyad[0], /original/);
  assert.match(updated.virtualText!.riyad[0], /revised/);
  assert.deepEqual(refreshed.mock.calls.map(call => call.arguments), [[8]]);

  // A queued note edit may run after a move. Clear the stale owner too.
  previousOwner = "22";
  writes.length = 0;
  assert.equal(await runEditIndex("moved"), true);
  assert.deepEqual(writes[0].body, [updated]);
  assert.deepEqual(writes[1].body, ["record_22"]);

  t.mock.method(pool, "execute", async (sql: string) => {
    assert.match(sql, /SELECT id FROM hadiths_virtual WHERE hadithId=/);
    return [placements.map(({id}) => ({id}))];
  });
  payload = {before: emptyEditScope(), selector: {kind:"item",id:"21",bodyOnly:true},cachePublished:1};
  original = "New report text";
  writes.length = 0;
  assert.equal(await runEditIndex("item"), true);
  assert.equal(writes.length, 1);
  const [revised] = writes[0].body as typeof updated[];
  assert.equal(revised.bookOrdinal, 101);
  assert.equal(revised.original, original);
  assert.deepEqual(revised.references, updated.references);
  assert.deepEqual(revised.virtualReferences, updated.virtualReferences);
  assert.deepEqual(revised.virtualText, updated.virtualText);

  payload = {before: emptyEditScope(), selector: {kind:"grades",id:"21"},cachePublished:1};
  grade = "Updated grade";
  writes.length = 0;
  assert.equal(await runEditIndex("grades"), true);
  assert.equal(writes.length, 1);
  const [graded] = writes[0].body as typeof updated[];
  assert.equal(graded.bookOrdinal, 101);
  assert.equal(graded.primaryGrade?.grade_en, grade);
  assert.deepEqual(graded.virtualReferences, updated.virtualReferences);
  assert.deepEqual(graded.references, updated.references);
  assert.deepEqual(graded.virtualText, updated.virtualText);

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

canonicalTest("Quran suggestions query only the scoped Meilisearch index", async t => {
  const { autocompleteSuggestions } = await import("../server/features/search/searchService.js");
  const previous = settings.search.meilisearch;
  settings.search.meilisearch = {...previous, host: "http://meili.test", searchKey: "fixture"};
  t.after(() => { settings.search.meilisearch = previous; });
  t.mock.method(pool, "execute", async (sql: string) => sql.includes("quran_reading_names") ? [[]] : [[{
    id: 0, type: "quran", alias: "quran", shortName: "القرآن", shortName_en: "Quran",
  }, { id: 1, type: "dictionary", alias: "quran-dictionary" }]]);
  t.mock.method(pool, "query", async () => [[]]);
  const term = "لا تدري لعل الله";
  const request = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    assert.equal(new URL(req.url).hostname, "meili.test");
    const body = await req.json();
    assert.equal(body.federation.limit, 10);
    assert.equal(body.federation.facetsByIndex, undefined);
    assert.equal(body.queries[1].q, '"' + term + '"');
    for (const query of body.queries) {
      assert.equal(query.indexUid, previous.index);
      assert.deepEqual(query.locales, ["ara"]);
      assert.equal(query.matchingStrategy, "all");
      assert.deepEqual(query.filter, ['((corpus = "intro" AND book = "quran") OR corpus = "quran")', 'book != "en-khattab"']);
    }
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
  await publishReaderEdit("first", undefined, ["record_21", "record_7"]);
  await publishReaderEdit("second", undefined, ["record_21"]);
  assert.deepEqual(await pendingGradeDocuments(["record_22", "record_7"]), new Set(["record_7"]));
  assert.equal((await reportGradeData("21")).legacy[0].grade_en, "Sound");
  await forgetReaderEdit("first");
  assert.deepEqual(await pendingGradeDocuments(["record_21", "record_7"]), new Set(["record_21"]));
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

canonicalTest("general hadith pagination requests only the current page and needs no SQL deduplication", async t => {
  const { search, toDocument } = await import("../server/features/search/searchService.js");
  const previous = settings.search.meilisearch;
  settings.search.meilisearch = {...previous, host: "http://meili.test", searchKey: "fixture"};
  t.after(() => { settings.search.meilisearch = previous; });
  const sql = t.mock.method(pool, "execute", async () => { throw Error("Unexpected SQL"); });
  const get = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = await new Request(input, init).json();
    assert.equal(body.offset, 100);
    assert.equal(body.limit, 2);
    return Response.json({hits: [21, 22].map(id => toDocument("record", {
      sourceId: id, book: "bukhari", url: "/bukhari:" + id, corpus: "hadith", original: "Report",
      virtualReferences: [{ id: String(id + 10), book: "riyad", num: String(id), title: "Riyad " + id, notes: { ar: null, en: "Explanation" } }],
    }))});
  });
  const result = await search("explanation", {corpus: "hadith"}, {size: 1, offset: 100});
  assert.deepEqual(result.items.map(hit => hit.url), ["/riyad:21"]);
  assert.deepEqual(result.items[0].references, ["bukhari:21","riyad:21"]);
  assert.equal(result.nextOffset, 101);
  assert.equal(get.mock.callCount(), 1);
  assert.equal(sql.mock.callCount(), 0);
});

canonicalTest("a typo in the second Arabic note selects that entry using the indexed byte offsets", async t => {
  const { search, toDocument } = await import("../server/features/search/searchService.js");
  const previous = settings.search.meilisearch;
  settings.search.meilisearch = { ...previous, host: "http://meili.test", searchKey: "fixture" };
  t.after(() => { settings.search.meilisearch = previous; });
  const doc = toDocument("record", {
    sourceId: 9, corpus: "hadith", book: "bukhari", original: "Report", url: "/bukhari:2",
    virtualReferences: ["الشرح", "الاختلاط"].map((ar, i) => ({
      book: "riyad", num: String(i + 1), title: "الرياض", id: String(i + 7), notes: { ar, en: null },
    })),
  });
  const needle = "الاختلاط";
  const start = Buffer.from(doc.virtualText!.riyad[1]).indexOf(needle);
  const request = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = await new Request(input, init).json();
    if (!body.showMatchesPosition) return Response.json({ hits: [doc] });
    assert.deepEqual(body.filter, ['virtualReferences.id IN ["7","8"]']);
    assert.equal(body.limit, 1);
    return Response.json({ hits: [{ id: doc.id, _matchesPosition: {
      "virtualText.riyad": [{ indices: [1], start, length: Buffer.byteLength(needle) }],
    } }] });
  });
  const result = await search("الاختلاطز", {}, { size: 1, offset: 0 });
  assert.equal(request.mock.callCount(), 2);
  assert.equal(result.items[0].url, "/riyad:2");
  assert.match(result.items[0].snippet, /الاختلاط/);
});

test("a citation in a commentary-only search stays a full text query", async t => {
  const { default: runtime } = await import("../server/runtime.js");
  const { searchFilters } = await import("../server/features/search/searchService.js");
  const previousBooks = runtime.books;
  t.after(() => { runtime.books = previousBooks; });
  runtime.books = [{ alias: "bukhari", type: "hadith" }];
  const { hadith } = await searchFilters("Bukhari 1", { corpus: "sharh" });
  assert.equal(hadith.reference, undefined);
  assert.equal(hadith.query, "bukhari 1");
  assert.deepEqual(hadith.filter, ['corpus = "sharh"']);
});

test("only Arabic-only text defaults to the Arabic search locale", async t => {
  const { corpusSearch } = await import("../server/features/search/client.js");
  const previous = settings.search.meilisearch;
  settings.search.meilisearch = { ...previous, host: "http://meili.test", searchKey: "fixture" };
  t.after(() => { settings.search.meilisearch = previous; });
  const locales: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = await new Request(input, init).json();
    locales.push(body.locales);
    return Response.json({ hits: [] });
  });
  const run = corpusSearch("test");
  for (const query of ["حياة", '"بارك عليك"', "book حياة", "life", "", "١٢٣"])
    await run(query, {});
  await run("حياة", { locales: ["eng"] });
  assert.deepEqual(locales, [["ara"], ["ara"], undefined, undefined, undefined, undefined, ["eng"]]);
});
