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

test("old tafseer links and bare slash addresses point at a validated ayah", () => {
  assert.deepEqual(readerAlias("/tafseer/11/2", "?lang=ar"), {path: "/quran:11:2?lang=ar", status: 301});
  assert.equal(readerAlias("/3/116/", "")?.path, "/quran:3:116");
  assert.equal(readerAlias("/2/255-257", "")?.path, "/quran:2:255-257");
  for (const path of ["/tafseer/1/8", "/1/8", "/2/3-1", "/3/116/7", "/quran/3/116", "/0001/1"])
    assert.equal(readerAlias(path, ""), undefined, path);
});

test("retired activity pages, tags and copied chapter URLs keep their scope", () => {
  assert.equal(readerAlias("/bukhari/87%20", "?o=10")?.path, "/bukhari/87?o=10");
  assert.equal(readerAlias("/liked", "")?.path, "/community");
  assert.equal(readerAlias("/highlights/rss", "")?.path, "/feed.atom");
  assert.equal(readerAlias("/blog/feed", "")?.path, "/feed.atom");
  assert.equal(readerAlias("/tag/judgement_day", "?q=unrelated&lang=ar")?.path, "/?q=judgement+day&lang=ar");
  assert.equal(readerAlias("/quran/tag/faith", "")?.path, "/quran?q=faith");
  for (const path of ["/blog/liked", "/tag/other/path", "/tag/%2F", "//tag/faith", "/highlights/edit"])
    assert.equal(readerAlias(path, ""), undefined, path);
});
