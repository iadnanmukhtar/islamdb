import assert from "node:assert/strict";
import test from "node:test";
import { riwayat } from "../shared/riwayat.js";
import { comparisons, wordComparison } from "../server/features/mcp/qiraat.js";
import { TOOLS, validateToolArguments } from "../server/features/mcp/services/toolSchemas.js";

test("MCP exposes one Qiraat lookup for a numbered ayah", () => {
  const name = "lookup_quran_qiraat";
  assert.equal(TOOLS.filter(tool => tool.name === name).length, 1);
  validateToolArguments(name, { surah: 1, ayah: 4 });
  for (const args of [{ surah: 1 }, { surah: 115, ayah: 1 }, { surah: 1, ayah: 0 },
    { surah: 2, ayah: 287 }, { surah: 1, ayah: 4, extra: true }])
    assert.throws(() => validateToolArguments(name, args));
});

test("Qiraat comparisons preserve pronunciation-only rules and distinguish missing editions", () => {
  const result = comparisons({ 2: [], 13: [{ ref: "1:6:2", base: "ٱلصِّرَٰطَ",
    change: { text: "ٱلصِّرَٰطَ", layer: "medial", rule: "إشمام الصاد زايًا" } }] });
  assert.equal(result.length, 19);
  assert.deepEqual(result.find(r => r.alias === "warsh")?.differences, []);
  assert.equal(result.find(r => r.alias === "qalun")?.differences, null);
  assert.equal(result.find(r => r.alias === "khalaf-hamzah")?.differences?.[0].rule, "إشمام الصاد زايًا");
});

test("word lookup requires an exact transmission and one-based word", () => {
  const name = "lookup_quran_qiraat_word";
  const args = { surah: 1, ayah: 4, word: 1, riwayah: "warsh" };
  for (const [, riwayah] of riwayat) validateToolArguments(name, { ...args, riwayah });
  for (const invalid of [{ word: 0 }, { word: 1.5 }, { riwayah: "duri" }, { word: "1" }])
    assert.throws(() => validateToolArguments(name, { ...args, ...invalid }));
  assert.throws(() => validateToolArguments(name, { surah: 1, ayah: 4 }));
});

test("word lookup distinguishes missing, baseline, unmarked and pronunciation-only forms", () => {
  const edition = riwayat.find(([, alias]) => alias === "khalaf-hamzah")!;
  const ref = "1:6:2", base = "ٱلصِّرَٰطَ";
  const differences = [{ ref, base, change: { text: base, layer: "medial" as const, rule: "إشمام الصاد زايًا" } }];
  const result = wordComparison(ref, base, edition, differences);
  assert.equal(result.status, "different");
  assert.equal(result.reading, base);
  assert.match(result.explanation!, /إشمام/);
  assert.equal(wordComparison("1:6:1", "ٱهْدِنَا", edition, differences).status, "no_marked_difference");
  assert.equal(wordComparison(ref, base, edition).reading, null);
  assert.equal(wordComparison(ref, base, riwayat[0], []).status, "baseline");
});

test("both MCP descriptions include Qiraat and riwayat as standalone words", () => {
  for (const name of ["lookup_quran_qiraat", "lookup_quran_qiraat_word"]) {
    const description = TOOLS.find(tool => tool.name === name)?.description ?? "";
    assert.match(description, /\bqiraat\b/i, name);
    assert.match(description, /\briwayat\b/i, name);
  }
});
