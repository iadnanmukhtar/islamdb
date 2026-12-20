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

test("reflections preserve the commentary reader path and note anchor", async () => {
  const { sourceUrl } = await import("../server/features/community/services/reflectionContent.js");
  const url = "/sharh/adab-salahi/adab:660#note-sharh-77108";
  assert.equal(sourceUrl({ type: "content", hadithId: 66790, ref_num: "items/66790", source_url: url }, "hadiths_comments"), url);
  assert.equal(sourceUrl({ ref_num: "adab:660" }, "hadiths_comments"), "/adab:660#comments");
  assert.equal(sourceUrl({ post_slug: "example" }, "blog_comments"), "/blog/example#blog-comments");
});

test("reflection links use the chapter topic and a readable source citation", async () => {
  const { reflectionLink } = await import("../server/features/community/services/reflectionContent.js");
  const row = {
    type: "content", ref_num: "items/66790", hadithId: 66790,
    topic: "Allah is angry with the person who does not ask",
    book_name: "al-Adab al-Mufrad", report_number: "660", content_title: "Adil Salahi",
    source_url: "/sharh/adab-salahi/adab:660#note-sharh-77108",
  };
  assert.deepEqual(reflectionLink(row, "hadiths_comments"), {
    title: row.topic, citation: "al-Adab al-Mufrad 660 · Adil Salahi", url: row.source_url,
  });
  assert.equal(reflectionLink({ ...row, topic: null }, "hadiths_comments").title, "al-Adab al-Mufrad 660");
  assert.equal(reflectionLink({ type: "content", content_title: "Tafsir — Quran 2:255" }, "hadiths_comments").title, "Tafsir — Quran 2:255");
});
