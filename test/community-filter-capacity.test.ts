import assert from "node:assert/strict";
import { test } from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { pool } = await import("../server/db.js");
const { default: community } = await import("../server/features/community/services/Community.js");

test("guest activity filters require sign-in before database work", async t => {
  const queries: string[] = [];
  t.mock.method(pool, "execute", async (sql: string) => { queries.push(sql); return [[]]; });
  t.mock.method(pool, "query", async (sql: string) => {
    queries.push(sql);
    if (sql.includes("FROM community_activity_state")) return [[{ version: 1 }]];
    return [[]];
  });

  for (const options of [{ tag: ["fasting", "faith"] }, { category: "Hadith" }, { kind: "article" }])
    await assert.rejects(community.feed(options), { status: 401 });
  assert.equal(queries.length, 0);
  await community.feed({ kind: "all", offset: 20 });
  assert.ok(queries.some(sql => sql.includes("FROM community_activity a")));
  queries.length = 0;
  await community.feed({ tag: "fasting", category: "Hadith" }, { uid: "reader" });
  assert.ok(queries.some(sql => sql.includes("p.public_tags) REGEXP") && sql.includes("p.public_category=?")));
});
