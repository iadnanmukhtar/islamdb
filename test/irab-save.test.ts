import test from "node:test";
import assert from "node:assert/strict";
import express from "express";

process.env.ISLAMDB_MYSQL_URL = "mysql://test@127.0.0.1/islamdb_test";
test("Iʿrab PATCH validates the locked pair and commits its index job atomically", async (t) => {
  const { pool } = await import("../server/db.js");
  const { default: access } = await import("../server/features/account/services/AdminAccess.js");
  t.mock.method(access, "authorize", (_req: unknown, _res: unknown, next: () => void) => next());
  await import("../server/features/study/studyGateway.js");
  const { contentEditing } = await import("../server/features/reader/contentEditing.js");
  const events: string[] = [];
  t.mock.method(pool, "query", async () => [[]]);
  t.mock.method(pool, "getConnection", async () => ({
    async beginTransaction() {},
    async rollback() {
      events.push("rollback");
    },
    async commit() {
      events.push("commit");
    },
    release() {},
    destroy() {},
    async execute(sql: string, params: string[]) {
      if (sql.includes("GET_LOCK")) return [[{ ok: 0 }]];
      if (sql.startsWith("SELECT scope")) return [[]];
      if (sql.startsWith("SELECT other.content")) return [[{ content: "مكرر" }]];
      if (sql.startsWith("SELECT content, dataset")) return [[{ catalogType: "abrogation", content: "النص" }]];
      if (sql.startsWith("UPDATE quran_study_notes")) {
        assert.deepEqual(params, ["نص جديد", "55"]);
        events.push("note");
        return [[]];
      }
      if (sql.startsWith("SELECT s.content")) return [[{ ownerId: 1, content: "نص", notes: "" }]];
      if (sql.startsWith("UPDATE books")) return [[]];
      if (sql.startsWith("UPDATE quran_irab_sections")) {
        assert.deepEqual(params, ["نص[^1]", "[^1]: شرح", "42"]);
        events.push("update");
      } else {
        assert.match(sql, /INSERT INTO islamdb_content_index_jobs/);
        assert.equal(JSON.parse(params[1]).selector.kind, events.at(-1) === "note" ? "studyNote" : "irab");
        events.push("queue");
      }
      return [[]];
    },
  }));
  const app = express();
  app.use(express.json(), contentEditing);
  app.use(((err, req, res, next) =>
    res.status(err.status || 500).json({ error: err.message })) as express.ErrorRequestHandler);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => {
    server.close();
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const patch = async (content: string, notes = "", original = "نص") =>
    fetch("http://127.0.0.1:" + address.port + "/irab/42", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        changes: [
          { field: "content", original, value: content },
          { field: "notes", original: "", value: notes },
        ],
      }),
    });
  assert.equal((await patch("نص[^1]")).status, 400);
  assert.equal((await patch("مكرر")).status, 400);
  assert.equal((await patch("نص آخر", "", "قديم")).status, 409);
  const saved = await patch("نص[^1]", "[^1]: شرح");
  assert.deepEqual(await saved.json(), { saved: true, cacheTags: ["irab:42"], refreshPending: true });
  assert.deepEqual(events.slice(0, 6), ["rollback", "rollback", "rollback", "update", "queue", "commit"]);
  const saveNote = (value: string, original = "النص") =>
    fetch("http://127.0.0.1:" + address.port + "/studyNote/55", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes: [{ field: "content", original, value }] }),
    });
  assert.equal((await saveNote("نص<br>")).status, 400);
  assert.equal((await saveNote("نص جديد", "قديم")).status, 409);
  assert.deepEqual(await (await saveNote("نص جديد")).json(), {
    saved: true,
    cacheTags: ["studyNote:55"],
    refreshPending: true,
  });
  assert.ok(events.join(" ").includes("note queue commit"));
});
