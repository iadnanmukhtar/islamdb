import test from "node:test";
import assert from "node:assert/strict";
import type { RowDataPacket } from "mysql2";
import type { OAuth2Client } from "google-auth-library";

process.env.ISLAMDB_MYSQL_URL = "mysql://fixture@127.0.0.1:1/islamdb_test";
const { default: Notebook } = await import("../server/features/notebook/services/NotebookDrive.js");
const { pool } = await import("../server/db.js");

function drive(uid = "member", folder_id = "folder") {
  return new Notebook.Store(uid, {folder_id} as RowDataPacket, {} as OAuth2Client);
}

test("a busy notebook is retryable and releases its connection without starting a write", async t => {
  let releases = 0;
  t.mock.method(pool, "getConnection", async () => ({
    query: async (sql: string) => {
      assert.match(sql, /GET_LOCK/);
      return [[{acquired:0}]];
    },
    release() { releases++; },
  }));
  await assert.rejects(Notebook.save("member", {}), {status:503});
  assert.equal(releases, 1);
});

test("external Markdown edits with an old checksum cannot be overwritten by a stale save", async t => {
  const store = drive();
  const note = Notebook.validate({source_key:"general", title:"Notebook", markdown:"Original"});
  const raw = Notebook.encode(note);
  const saved = Notebook.decode(raw, "general");
  assert.equal(saved.needsChecksum, false);
  const edited = Notebook.decode(raw.replace("Original", "Edited outside Notebook"), "general");
  assert.notEqual(edited.revision, saved.revision);
  assert.equal(edited.needsChecksum, true);
  t.mock.method(store, "folder", async () => "folder");
  t.mock.method(store, "mapping", async () => "file");
  t.mock.method(store, "read", async () => ({...edited, version:"2", _id:"file"}));
  t.mock.method(pool, "query", async () => [[]]);
  const upload = t.mock.method(store, "upload", async () => { throw Error("unexpected write"); });
  await assert.rejects(store.save({...saved, version:"1", markdown:"Stale draft"}), {
    status:409, message:/changed elsewhere/,
  });
  assert.equal(upload.mock.calls.length, 0);
});

test("concurrent overview requests share work only within the same account and folder", async t => {
  const store = drive();
  const calls = t.mock.method(Notebook.Store.prototype, "all", async (partial: {skipped: number}) => {
    partial.skipped = 1;
    return [];
  });
  const results = await Promise.all([
    ...Array.from({length: 30}, () => drive().overview()),
    drive("another").overview(), drive("member", "other").overview(),
  ]);
  assert.equal(calls.mock.calls.length, 3);
  assert.ok(results.every(result => result.skipped === 1));
  await store.overview();
  assert.equal(calls.mock.calls.length, 4);
  calls.mock.mockImplementationOnce(async () => { throw Error("Drive timeout"); });
  await assert.rejects(store.overview(), /Drive timeout/);
  await store.overview();
  assert.equal(calls.mock.calls.length, 6);
});

test("a routine card refresh only schedules imports for unknown Markdown files", async t => {
  const store = drive();
  t.mock.method(store, "folder", async () => "folder");
  t.mock.method(pool, "query", async () => [[{file_id:"existing",source_key:"general"}]]);
  const files = [
    {id:"existing", name:"Note.md", mimeType:"text/markdown"},
    {id:"photo", name:"Photo.jpg", mimeType:"image/jpeg"},
    {id:"google", name:"Doc.md", mimeType:"application/vnd.google-apps.document"},
  ];
  t.mock.method(store, "request", async () => ({data:{files}}));
  const discovery = t.mock.method(store, "scheduleDiscovery", async () => {});
  await store.cards(new Map());
  assert.equal(discovery.mock.calls.length, 0);
  files.push({id:"new",name:"Other.MD",mimeType:"text/plain"});
  await store.cards(new Map());
  assert.deepEqual(discovery.mock.calls.map(call => call.arguments), [[["new"]]]);
});

test("a listing that lags a save cannot evict the cached note or its history", async t => {
  const {createHash} = await import("node:crypto");
  const store = drive();
  t.mock.method(store, "folder", async () => "folder");
  t.mock.method(pool, "query", async () => [[{file_id:"file", source_key:"general"}]]);
  const file = {id:"file", version:"4", parents:["folder"], mimeType:"text/markdown", trashed:false,
    appProperties:{source_hash:createHash("sha256").update("general").digest("hex")}};
  const requests = t.mock.method(store, "request", async (path: string) =>
    path.endsWith("/file") ? {data:file} : {data:{files:[]}});
  const versions = new Map([["file","4"]]);
  const synced = await store.cards(versions);
  assert.deepEqual(synced.keys, ["general"]);
  assert.deepEqual(synced.notes, []);
  assert.equal(requests.mock.calls.length, 2);
  file.trashed = true;
  assert.deepEqual((await store.cards(versions)).keys, []);
  requests.mock.mockImplementation(async (path: string) => {
    if (path.endsWith("/file")) throw Object.assign(Error("Drive timeout"), {status:503});
    return {data:{files:[]}};
  });
  await assert.rejects(store.cards(versions), /Drive timeout/);
});

test("background discovery never requests the write lock just to list a folder", async t => {
  const store = drive("read-only-discovery");
  t.mock.method(pool, "query", async () => [[{file_id:"registered"}]]);
  const locks = t.mock.method(pool, "getConnection", async () => { throw Error("unexpected lock"); });
  const requests = t.mock.method(store, "request", async () => ({data:{files:[
    {id:"registered", name:"Note.md", mimeType:"text/markdown"},
    {id:"other", name:"Image.png", mimeType:"image/png"},
  ]}}));
  await store.scheduleDiscovery();
  assert.equal(requests.mock.calls.length, 1);
  assert.equal(locks.mock.calls.length, 0);
});

test("an import rechecks every file before changing any note", async t => {
  const store = drive();
  t.mock.method(pool, "query", async () => [[]]);
  const imports = t.mock.method(store, "importDiscoveredFile", async () => {});
  t.mock.method(store, "request", async (path: string) => ({data:{
    id:path.split("/").pop(), name:"Note.md", mimeType:"text/markdown",
    parents:[path.endsWith("/moved") ? "other" : "folder"],
  }}));
  await assert.rejects(store.discover(["eligible", "moved"]), {status:400});
  assert.equal(imports.mock.calls.length, 0);
  await store.discover(["eligible"]);
  assert.equal(imports.mock.calls.length, 1);
});
