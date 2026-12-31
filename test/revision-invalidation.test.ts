import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { contentEditTags } from "../shared/reader-body-tags.js";

process.env.ISLAMDB_MYSQL_URL = "mysql://test@127.0.0.1/islamdb_test";

test("revision POST queues only the applicable navigation refresh", async t => {
  const { pool } = await import("../server/db.js");
  await import("../server/features/study/studyGateway.js");
  const { editorActions } = await import("../server/features/reader/editorActions.js");
  const { bodyEditTags } = await import("../server/features/search/bodyEdit.js");
  let record = {};
  t.mock.method(pool, "execute", async (sql: string) => {
    if (sql.startsWith("SELECT t.*") || sql.startsWith("SELECT title,title_en"))
      return [[{ alias: "shuab", level: 1, ...record }]];
    return [[]];
  });
  t.mock.method(pool, "query", async () => [[]]);
  const stop = Error("Captured job before mutation");
  t.mock.method(pool, "getConnection", async () => ({
    destroy() {},
    async execute(sql: string, params: string[]) {
      if (sql.includes("GET_LOCK")) return [[]];
      assert.match(sql, /INSERT INTO islamdb_content_index_jobs/);
      Object.assign(stop, { selector: JSON.parse(params[1]).selector });
      throw stop;
    },
  }));
  const app = express();
  app.use(express.json(), (req, _res, next) => {
    Object.assign(req, { user: { uid: "editor" } });
    next();
  }, editorActions);
  app.use(((error, _req, res, next) => {
    if (error === stop) res.json(error.selector);
    else next(error);
  }) as express.ErrorRequestHandler);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  for (const [kind, op, source, membership] of [
    ["heading", "toc.revise", { intro: "مقدمة" }, "reader:introductions"],
    ["headingSharh", "hdith_toc_sharh.revise", { text_en: "Explanation" }, "reader:sharh-membership"],
    ["sharh", "hdith_sharh.revise", { text: "شرح" }, "reader:sharh-membership"],
  ] as const) {
    for (const readable of [true, false]) {
      record = readable ? source : {};
      const id = "169916";
      const response: Response = await fetch(`http://127.0.0.1:${address.port}/${kind}/${id}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, op, revision: "", stableNavigation: !readable }),
      });
      assert.equal(response.status, 200);
      const selector = await response.json();
      assert.equal(selector.bodyOnly, true);
      assert.equal(selector.refreshSubdivisions, false);
      const tags = contentEditTags(bodyEditTags(selector.kind, selector.id), selector);
      assert(tags.includes(kind + ":" + id));
      assert.equal(tags.includes(membership), !readable);
    }
  }
});
