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

test("old tafseer links and bare slash addresses preserve section semantics", () => {
  assert.deepEqual(readerAlias("/tafseer/11/2", "?lang=ar"), {path: "/quran/11/2?lang=ar", status: 302});
  assert.equal(readerAlias("/3/116/", "")?.path, "/quran/3/116");
  assert.equal(readerAlias("/2/255-257", "")?.path, undefined);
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

test("only well-formed historical error links and encoded passages are recovered", () => {
  assert.equal(readerAlias("/quran/error", "?status=404&ref=%2Fquran%2F10%2F21")?.path, "/quran/10/21");
  assert.equal(readerAlias("/quran/error/404/quran/translations/4/92", "")?.path, "/quran/translations/quran:4:92");
  assert.equal(readerAlias("/quran/en-khattab/quran%3A17%3A23-24", "")?.path, "/quran/en-khattab/quran:17:23-24");
  for (const ref of ["//example.org", "/quran/1/8", "/quran/2/3/4", "/quran/2/3?next=other"])
    assert.equal(readerAlias("/quran/error", "?status=404&ref=" + encodeURIComponent(ref)), undefined);
});

test("archived section errors retain edition and heading numbers, encoded verses retain ayah semantics", () => {
  assert.deepEqual(readerAlias("/quran/error/410/quran/en-ghali/18/11", "?lang=ar"),
    {path: "/quran/en-ghali/18/11?lang=ar", status: 302});
  assert.equal(readerAlias("/quran/error/410/quran/49/2/4", "")?.path, "/quran/49/2/4");
  assert.equal(readerAlias("/quran/error/410//invalid/49/2", ""), undefined);
  assert.equal(readerAlias("/quran%3A11%3A2", "")?.path, "/quran:11:2");
  assert.equal(readerAlias("/quran/en-khattab/passage%3A11%3A2", "")?.path, "/quran/en-khattab/quran:11:2");
});
