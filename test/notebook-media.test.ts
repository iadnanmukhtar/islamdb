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
  const bytes = Buffer.from([0, 255, 27, 34, 8, 191]);
  const client = {request: async (opts: {url:string; method?:string; data?:unknown; params?:{q?:string}}) => {
    if (opts.url.includes("/upload/")) {
      assert.ok(Buffer.isBuffer(opts.data));
      assert.ok(opts.data.includes(bytes));
      assert.ok(opts.data.includes(Buffer.from('"parents":["folder"]')));
      assert.ok(opts.data.includes(Buffer.from('"name":"ملف.png"')));
      return {data: {id:"asset"}};
    }
    if (opts.method === "POST") {
      assert.deepEqual(opts.data, {name:"attachments",parents:["root"],mimeType:"application/vnd.google-apps.folder"});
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
});
