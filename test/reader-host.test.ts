import assert from "node:assert/strict";
import { test } from "node:test";
import { readerHostRedirect } from "../client/src/shared/site-brand.js";

test("the Quran domain root opens its library on the same host", () => {
  const quran = "https://quran.islamunlocked.com";
  assert.equal(readerHostRedirect(new URL(quran)), quran + "/quran");
  assert.equal(readerHostRedirect(new URL(quran + "/?q=mercy#results")), quran + "/quran?q=mercy#results");
  assert.equal(readerHostRedirect(new URL(quran + "/quran")), undefined);
  assert.equal(readerHostRedirect(new URL("https://hadithunlocked.com/")), undefined);
});
