import assert from "node:assert/strict";
import { test } from "node:test";
import { bookCoverPath } from "../shared/book-cover.js";

test("cover URLs track shelf attributes even without a revision timestamp", () => {
  const book = { alias: "makki", type: "tafsir", name: "تَفْسِيرُ مَكِّيّ", authorShortName: "مَكِّيُّ بْنُ أَبِي طَالِبٍ الْقَيْسِيُّ" };
  const current = bookCoverPath(book);
  assert.equal(bookCoverPath({ ...book }), current);
  assert.notEqual(bookCoverPath({ ...book, name: "تَفْسِيرُ المَكِّيّ" }), current);
  assert.notEqual(bookCoverPath({ ...book, authorShortName: "" }), current);
  assert.notEqual(bookCoverPath({ ...book, type: "book" }), current);
  assert.equal(bookCoverPath(undefined), undefined);
});
