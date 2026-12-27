import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSharhCitations } from "../server/features/sharh/quranCitations.js";

const site = "https://quran.islamunlocked.com";

test("Sharh verse citations retain their labels, surrounding Markdown and complete ranges", () => {
  const before = `  ([Aʿrāf 7:170](${site}/quran/7/170))\n[^1]: [Qiyāmah 75:3–4](/quran/75/3) and [2:1-3](https://hadithunlocked.com/quran/2:1-3) [5:24](${site}/quran/5#24)  `;
  const after = `  ([Aʿrāf 7:170](${site}/quran:7:170))\n[^1]: [Qiyāmah 75:3–4](${site}/quran:75:3-4) and [2:1-3](${site}/quran:2:1-3) [5:24](${site}/quran:5:24)  `;
  assert.equal(normalizeSharhCitations(before), after);
  assert.equal(normalizeSharhCitations(after), after);
});

test("Sharh keeps section, edition, external, conflicting and invalid links intact", () => {
  for (const link of [
    "[Study section 3](/quran/2/3)", "[2:3](/quran/2/3?mode=study)",
    "[2:3](/quran/tafsir/ibn-kathir/quran:2:3)", "[2:3](/quran/translations/quran:2:3)",
    "[2:3](https://example.org/quran/2/3)", "![2:3](/quran/2/3)",
    "[2:30](/quran/2/3)", "[3:3](/quran/2/3)", "[2:3–6](/quran/2/3-4)",
    "[2:3](/quran/2/3-5)", "[2:3–1](/quran/2/3)", "[1:8](/quran/1/8)",
    "[1:7–8](/quran/1/7)", "[115:1](/quran/115/1)",
  ]) assert.equal(normalizeSharhCitations(link), link);
});
