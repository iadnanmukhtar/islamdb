import assert from "node:assert/strict";
import { test } from "node:test";
import { readerHistory, recentSearches } from "../shared/reader-history.js";

test("history keeps the newest filters per query and six local searches", () => {
  const searches = recentSearches(["https://example.com/?q=bad", "//example.com?q=bad",
    "/other?q=bad", "/?q=+", "/quran?q=Mercy&b=quran", "/?q=mercy", "/?q=صبر",
    ...Array.from({length:6}, (_, i) => "/?q=" + i)]);
  assert.deepEqual(searches, ["/quran?q=Mercy&b=quran", "/?q=%D8%B5%D8%A8%D8%B1",
    "/?q=0", "/?q=1", "/?q=2", "/?q=3"]);
});

test("only whole Mushaf pages in range can be resumed", () => {
  for (const page of [0, 1.5, 605, NaN]) assert.equal(readerHistory({page}).page, undefined);
  for (const page of [1, 604]) assert.equal(readerHistory({page}).page, page);
});

test("history cleans copied RTL links before deduplication and retains the latest filters", () => {
  const q = "وبارك عليكما وجمع بينكما في خير";
  const clean = new URLSearchParams({ q }).toString();
  const marked = "/?q=%E2%80%8F" + clean.slice(2) + "&b=hadith&b=sharh";
  const history = readerHistory({ searches: [marked, "/?" + clean, "/?q=%E2%80%8F", "/quran?q=+Mercy+&b=quran"], page: 12 });
  assert.deepEqual(history, { searches: ["/?" + clean + "&b=hadith&b=sharh", "/quran?q=Mercy&b=quran"], page: 12 });
  assert.deepEqual(readerHistory(history), history);
});
