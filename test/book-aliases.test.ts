import assert from "node:assert/strict";
import { test } from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { default: aliases } = await import("../server/features/library/services/BookAliases.js");

test("historical book aliases preserve the passage and match whole URL components", () => {
  const books = [{ type: "hadith", alias: "new-name", properties: { url_aliases: ["old-name"] } }];
  assert.equal(aliases.canonicalPath("/old-name:100", books), "/new-name:100");
  assert.equal(aliases.canonicalPath("/old-name/1/2", books), "/new-name/1/2");
  assert.equal(aliases.canonicalPath("/old-name-extra:100", books), "");
});

test("historical short and scoped book links lead to the current catalog URL", () => {
  for (const [type, alias, old, scoped, destination] of [
    ["trans", "en-new", "en-old", "/quran/en-old", "/quran/en-new"],
    ["tafsir", "en-tafsir-new", "en-tafsir-old", "/quran/tafsir/old", "/quran/tafsir/new"],
    ["sharh", "new-sharh", "old-sharh", "/sharh/old-sharh", "/sharh/new-sharh"],
    ["sirah", "new-history", "old-history", "/old-history", "/new-history"],
  ]) {
    const books = [{ type, alias, properties: { url_aliases: [old] } }];
    for (const path of ["/" + old, scoped]) {
      assert.equal(aliases.canonicalPath(path + "/1", books), destination + "/1");
    }
  }
});
