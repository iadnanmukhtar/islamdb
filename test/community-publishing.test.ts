import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

test("drafts skip search and public saves commit a recoverable job without waiting for search", {timeout: 10000}, async t => {
  const state = await mkdtemp(join(tmpdir(), "community-publishing-"));
  t.after(() => rm(state, {recursive:true, force:true}));
  Object.assign(process.env, { ISLAMDB_STATE_DIR: state, ISLAMDB_MYSQL_URL: "mysql://test@127.0.0.1/islamdb_test",
    MEILI_HOST: "http://127.0.0.1:1", MEILI_WRITE_KEY: "test" });
  const { pool } = await import("../server/db.js");
  const { default: community } = await import("../server/features/community/services/Community.js");
  const { runEditIndex } = await import("../server/features/search/contentIndex.js");
  const user = {uid: "writer", name: "Writer", admin: true};
  const input = { kind: "article", title: "Test article", markdown: "An article for the test." };
  const post = { ...input, id: 42, author_uid: user.uid, handle: "writer", status: "draft", version: 1 };
  const jobs = new Map<string,string>();
  const events: string[] = [];
  const search = signal();
  const attempted = signal();
  const completed = signal();
  let fail = true;
  t.mock.method(pool, "query", async (sql: string) => {
    if (sql.startsWith("SELECT * FROM community_authors")) return [[{...user, handle: "writer"}]];
    if (sql.startsWith("SELECT p.*, a.handle")) return [[post]];
    return [[]];
  });
  t.mock.method(pool, "execute", async () => [[]]);
  t.mock.method(pool, "getConnection", async () => ({
    beginTransaction: async () => {}, commit: async () => { events.push("commit"); },
    rollback: async () => {}, release() {}, destroy() { completed.resolve(); },
    async query(sql: string, args: string[]) {
      if (sql.startsWith("INSERT INTO community_posts")) return [{insertId: post.id}];
      if (sql.startsWith("SELECT * FROM community_posts")) return [[post]];
      if (sql.startsWith("INSERT INTO islamdb_content_index_jobs")) {
        events.push("job");
        jobs.set(args[0], args[1]);
      }
      return [[]];
    },
    async execute(sql: string, args: string[]) {
      if (sql.startsWith("SELECT scope")) return [[{scope: jobs.get(args[0])}]];
      if (sql.includes("JSON_SET")) jobs.set(args[0], JSON.stringify({...JSON.parse(jobs.get(args[0])!), cachePublished: 1}));
      if (sql.includes("GET_LOCK")) return [[{ok: 1}]];
      if (sql.startsWith("DELETE FROM islamdb_content_index_jobs")) jobs.delete(args[0]);
      if (sql.includes("SELECT p.id sourceId")) {
        attempted.resolve();
        await search.promise;
        if (fail) throw new Error("simulated search outage");
      }
      return [[]];
    },
  }));
  await community.savePost(user, input);
  assert.equal(jobs.size, 0);
  events.length = 0;
  await community.savePost(user, {...input, version: 1, action: "publish"}, post.id);
  assert.deepEqual(events.slice(0,2), ["job","commit"]);
  await attempted.promise;
  const [id, scope] = [...jobs][0];
  assert.deepEqual(JSON.parse(scope), {communityPostId: "42", cacheTags: ["community:articles"], cachePublished: 1});
  search.resolve();
  await completed.promise;
  assert.ok(jobs.has(id));
  fail = false;
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: RequestInfo | URL) => {
    requests.push(String(url));
    return Response.json({ taskUid: 1, uid: 1, status: "succeeded" });
  });
  // A withdrawal before recovery must remove the stale document.
  assert.equal(await runEditIndex(id), true);
  assert.ok(requests.some(url => url.includes("article_42")));
  assert.equal(jobs.size, 0);
});

test("Community feed and detail preserve public sampler links and strip private destinations", async () => {
  const { default: community } = await import("../server/features/community/services/Community.js");
  const sampler = "https://hadithunlocked.com/help/notebook/sampler";
  const links = [sampler, "/help/notebook/sampler", "/notebook/app", sampler + "?note_source=private",
    "https://drive.google.com/file/d/private", "https://docs.google.com/document/d/private"];
  const view = community.postView({ kind: "note", id: 42, handle: "writer",
    public_markdown: links.map((url, i) => `[link${i}](${url})`).join(" ") });
  for (const html of [view.feedHtml, view.html]) {
    assert.ok(html.includes(`href="${sampler}"`));
    assert.ok(html.includes('href="/help/notebook/sampler"'));
    assert.doesNotMatch(html, /private|notebook\/app/);
    assert.match(html, /link2 link3 link4 link5/);
  }
});
