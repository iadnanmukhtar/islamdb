import assert from "node:assert/strict";
import { test } from "node:test";
import { communityFilterConcurrency } from "../shared/community-filter-capacity.js";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { pool } = await import("../server/db.js");
const { default: community } = await import("../server/features/community/services/Community.js");

test("equivalent public filters share a read and distinct filters have bounded capacity", async t => {
  let reads = 0;
  let fail = false;
  t.mock.method(pool, "execute", async () => [[]]);
  t.mock.method(pool, "query", async (sql: string) => {
    if (sql.includes("FROM community_activity_state")) return [[{ version: 1 }]];
    if (sql.includes("FROM community_activity a")) {
      reads++;
      if (fail) throw Error("database unavailable");
    }
    return [[]];
  });
  const topics = Array.from({ length: communityFilterConcurrency }, (_, i) => "topic" + i);
  const burst = topics.map(tag => community.feed({ tag }));
  burst.push(community.feed({ tag: " #TOPIC0 " }));
  await assert.rejects(community.feed({ tag: "another" }), { status: 503 });
  await Promise.all(burst);
  assert.equal(reads, topics.length);
  await Promise.all([community.feed({ tag: "topic0" }), community.feed({ tag: "topic0" }, { uid: "reader" })]);
  assert.equal(reads, topics.length + 2);
  fail = true;
  await assert.rejects(community.feed({ tag: "topic0" }), /database unavailable/);
  fail = false;
  await community.feed({ tag: "topic0" });
});
