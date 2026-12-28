import test from "node:test";
import assert from "node:assert/strict";
import type { RowDataPacket } from "mysql2";
import type { OAuth2Client } from "google-auth-library";
import { mediaUrl } from "../shared/notebook-media.js";

process.env.ISLAMDB_MYSQL_URL = "mysql://fixture@127.0.0.1:1/islamdb_test";
const { default: Notebook } = await import("../server/features/notebook/services/NotebookDrive.js");
const { pool } = await import("../server/db.js");

test("Drive media stays while referenced, goes to Trash on last removal and is restored on undo", async t => {
  const queue = new Map<string, number>();
  t.mock.method(pool, "query", async (sql: string, values: unknown[]) => {
    const [, id] = values as string[];
    if (sql.startsWith("INSERT IGNORE")) for (const [, key] of values[0] as string[][]) queue.set(key, queue.get(key) || 0);
    else if (sql.startsWith("DELETE")) queue.delete(id);
    else if (sql.startsWith("UPDATE")) queue.set(id,1);
    else if (sql.startsWith("SELECT file_id,trashed")) return [Array.from(queue, ([file_id,trashed]) => ({file_id,trashed}))];
    else throw Error(sql);
    return [[]];
  });
  const file = {id:"asset", parents:["folder"], appProperties:{notebook_media_root:"root",notebook_media_folder:"folder"},trashed:false};
  let other = mediaUrl(file.id);
  const changes: boolean[] = [];
  const client = {request: async (opts: {url:string; method?:string; data?:{trashed:boolean}}) => {
    if (opts.url.endsWith("/files")) return {data:{files:[{id:"other",name:"Other.md",mimeType:"text/markdown"}]}};
    if (opts.url.endsWith("/other")) return {data:other};
    assert.ok(opts.url.endsWith("/asset"));
    if (opts.method === "PATCH") {
      file.trashed = opts.data!.trashed;
      changes.push(file.trashed);
    }
    return {data:file};
  }};
  const store = new Notebook.Store("user", {folder_id:"root"} as RowDataPacket, client as unknown as OAuth2Client);
  t.mock.method(store, "mapping", async () => "current");
  await store.queueMedia(new Set(["asset"]));
  await store.reconcileMedia("current", "");
  assert.deepEqual(changes, []);
  other = "";
  await store.queueMedia(new Set(["asset"]));
  await store.reconcileMedia("current", "");
  await store.reconcileMedia("current", mediaUrl("asset"));
  assert.deepEqual(changes,[true,false]);
  file.appProperties.notebook_media_root = "another-root";
  await store.queueMedia(new Set(["asset"]));
  await store.reconcileMedia("current", "");
  assert.deepEqual(changes,[true,false]);
});

test("uploads create the attachments folder once and preserve original bytes and filename", async t => {
  let created = 0;
  let held = false;
  const locks = t.mock.method(pool, "getConnection", async () => ({
    query: async (sql: string, [name]: string[]) => {
      assert.match(name, /^notebook-media:/);
      held = sql.includes("GET_LOCK");
      return [[{acquired:1}]];
    },
    release() {},
  }));
  const bytes = Buffer.from([0, 255, 27, 34, 8, 191]);
  const client = {request: async (opts: {url:string; method?:string; data?:unknown; params?:{q?:string}}) => {
    if (opts.url.includes("/upload/")) {
      assert.equal(held, false);
      assert.ok(Buffer.isBuffer(opts.data));
      assert.ok(opts.data.includes(bytes));
      assert.ok(opts.data.includes(Buffer.from('"parents":["folder"]')));
      assert.ok(opts.data.includes(Buffer.from('"name":"ملف.png"')));
      return {data: {id:"asset"}};
    }
    if (opts.method === "POST") {
      assert.deepEqual(opts.data, {name:"attachments",parents:["root"],mimeType:"application/vnd.google-apps.folder"});
      assert.equal(held, true);
      created++;
      return {data:{id:"folder"}};
    }
    assert.match(opts.params?.q || "", /'root' in parents/);
    return {data:{files:created ? [{id:"folder"}] : []}};
  }};
  const store = new Notebook.Store("user", {folder_id:"root"} as RowDataPacket, client as unknown as OAuth2Client);
  t.mock.method(store,"folder",async () => "root");
  for (let i = 0; i < 2; i++) assert.deepEqual(await store.uploadMedia("ملف.png","image/png",bytes),{url:mediaUrl("asset"),image:true});
  assert.equal(created,1);
  assert.equal(locks.mock.calls.length, 1);
});

test("card sync reads bodies only for new or changed Drive files across metadata pages", async t => {
  const {createHash} = await import("node:crypto");
  const ids = ["unchanged", "changed", "new", "deleted"];
  t.mock.method(pool, "query", async () => [ids.map(file_id => ({file_id, source_key: "general:" + file_id}))]);
  const store = new Notebook.Store("user", {folder_id:"root"} as RowDataPacket, {} as OAuth2Client);
  t.mock.method(store, "folder", async () => "root");
  t.mock.method(store, "scheduleDiscovery", async () => {});
  t.mock.method(store, "request", async (_path: string, options: {params:{pageToken?: string}}) => {
    const second = !!options.params.pageToken;
    const files = (second ? ["new"] : ["unchanged", "changed"]).map(id => ({
      id, version:"2", mimeType:"text/markdown",
      appProperties: {source_hash:createHash("sha256").update("general:" + id).digest("hex")},
    }));
    return {data:{files, nextPageToken:second ? undefined : "next"}};
  });
  const reads = t.mock.method(store, "read", async (id: string, source_key: string) => ({
    _id:id, source_key, source_url:"/notebook", source_title:"General", version:"2", markdown:id,
  }));
  const result = await store.cards(new Map([["unchanged","2"],["changed","1"],["deleted","2"]]));
  assert.deepEqual(result.keys, ["general:unchanged", "general:changed", "general:new"]);
  assert.deepEqual(reads.mock.calls.map(call => call.arguments[0]), ["changed","new"]);
  assert.deepEqual(result.notes.map(note => note.markdown), ["changed","new"]);
});

test("duplicate titles reuse only the same owner's listed Drive revision", async t => {
  t.mock.method(pool, "query", async () => [[{file_id:"id", source_key:"other"}]]);
  const store = new Notebook.Store("owner", {folder_id:"root"} as RowDataPacket, {} as OAuth2Client);
  let version = "1";
  t.mock.method(store, "request", async () => ({data:{files:version ? [{id:"id", version, mimeType:"text/markdown"}] : []}}));
  const reads = t.mock.method(store, "read", async () => ({title:"Edited"}));
  store.rememberTitle({_id:"id", source_key:"other", title:"Original", version});
  assert.equal(await store.hasOtherTitle("new", "Original"), true);
  assert.equal(await store.hasOtherTitle("other", "Original"), false);
  assert.equal(reads.mock.calls.length, 0);
  const other = new Notebook.Store("another", {folder_id:"root"} as RowDataPacket, {} as OAuth2Client);
  other.request = store.request;
  other.read = store.read;
  assert.equal(await other.hasOtherTitle("new", "Original"), false);
  version = "2";
  assert.equal(await store.hasOtherTitle("new", "Edited"), true);
  version = "";
  assert.equal(await store.hasOtherTitle("new", "Edited"), true);
  assert.equal(reads.mock.calls.length, 3);
});
