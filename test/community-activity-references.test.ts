import assert from "node:assert/strict";
import { test } from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { pool } = await import("../server/db.js");
const { default: runtime } = await import("../server/runtime.js");
const { default: activity } = await import("../server/features/community/services/CommunityActivitySource.js");
const { default: email } = await import("../server/features/community/services/ActivityEmailSource.js");
const { reflectionLink, reflectionTarget } = await import("../server/features/community/services/reflectionContent.js");

runtime.surahs.push({ num: 41, name_en: "Fuṣṣilat", name_ar: "فصلت", alias: "fussilat", aliases: [],
  ayahs: 54, revelation: "makki", revelation_en: "Makki", revelation_ar: "مكية" });
runtime.books.push({ alias: "abudawud", shortName_en: "Abu Dawud" }, { alias: "tirmidhi", shortName_en: "Tirmidhi" });
const comments = "hadiths_comments";
const passage = {
  type: "toc", hadithId: 127358, source_alias: "quran", source_title: "Calling to God",
  level: 2, h1: "41.00", h2: "6.00", source_start: "41:33", source_end: "41:44",
};
const reference = "Fussilat 41:33-44";
const url = "/quran/41/6#study-reflections-127358";

test("reflections, reposts and likes resolve the current passage even with missing or conflicting references", () => {
  for (const ref_num of [null, "127358", "quran/41/6", "tirmidhi:2075"]) {
    const row = { ...passage, ref_num };
    assert.deepEqual(reflectionLink(row, comments), { title: "Reflection on " + reference, url });
    assert.deepEqual(reflectionTarget(row, comments), { reference, url });
    assert.deepEqual(activity.fromRow(row), { reference, url, title: passage.source_title });
  }
  const moved = { ...passage, level: 3, h2: "7.00", h3: 2, source_end: "41:33" };
  assert.deepEqual(reflectionLink(moved, comments), {
    title: "Reflection on Fussilat 41:33", url: "/quran/41/7/2#study-reflections-127358",
  });
});

test("public report and ayah labels preserve source links and recover missing references", () => {
  for (const ref_num of ["abudawud:2146", null, "80001"]) {
    const report = { type: "hadith", hadithId: 80001, ref_num, source_alias: "abudawud", source_number: "2146" };
    assert.deepEqual(reflectionLink(report, comments), {
      title: "Reflection on Abu Dawud 2146", url: "/abudawud:2146#comments",
    });
  }
  assert.deepEqual(reflectionLink({ type: "hadith", ref_num: "quran:41:34" }, comments), {
    title: "Reflection on Fussilat 41:34", url: "/quran/translations/quran:41:34#comments",
  });
  assert.equal(activity.fromRow({ type: "toc", ref_num: "tirmidhi:2075" }).reference, "Tirmidhi 2075");
});

test("unavailable sources never expose row IDs or invent reader links", () => {
  for (const type of ["content", "toc", "hadith"]) {
    for (const ref_num of [null, "123456", "items/123456", "heading:123456"]) {
      const row = { type, hadithId: 123456, ref_num };
      assert.equal(reflectionLink(row, comments).title, "Reflection");
      assert.deepEqual(reflectionTarget(row, comments), { reference: "", url: "/community" });
    }
  }
  assert.equal(reflectionLink({ post_slug: "123456" }, "blog_comments").title, "Discussion on a blog post");
});

test("notification subjects resolve numeric targets without sending email", async t => {
  const site = runtime.settings.site;
  runtime.settings.site = { url: "https://example.org", quranUrl: "https://quran.example.org" };
  t.after(() => { runtime.settings.site = site; });
  t.mock.method(pool, "execute", async () => [[passage]]);
  const result = await email.describe({ type: "toc", targetId: passage.hadithId, ref: "127358" });
  assert.equal(result.subject, "Calling to God · " + reference);
  assert.equal(result.url, "https://quran.example.org" + url);
});
