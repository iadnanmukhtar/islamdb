import assert from "node:assert/strict";
import { test } from "node:test";
import { readerAlias } from "../client/src/shared/book-redirect.js";
import { readerHostRedirect } from "../shared/reader-host.js";

test("short Quran references resolve before host routing and retain reader options", () => {
  const alias = readerAlias("/6:125", "?lang=en");
  assert.deepEqual(alias, { path: "/quran:6:125?lang=en", status: 301 });
  assert.equal(readerHostRedirect(new URL(alias.path, "https://hadithunlocked.com")),
    "https://quran.islamunlocked.com/quran:6:125?lang=en");
  assert.equal(readerAlias("/quran/3:133-135/", "")?.path, "/quran:3:133-135");
  assert.equal(readerAlias("/6%3A125", "")?.path, "/quran:6:125");
  assert.equal(readerAlias("/quran/4:12", "")?.path, "/quran:4:12");
});

test("leave invalid references, headings, canonical paths and unrelated URLs alone", () => {
  for (const path of ["/115:1", "/1:8", "/1:1-8", "/2:3-2", "/0:0", "/quran/2/3",
    "/quran:6:125", "/bukhari:4", "/6:125/extra", "//6:125"])
    assert.equal(readerAlias(path, ""), undefined, path);
});
