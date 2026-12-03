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
