import assert from "node:assert/strict";
import test from "node:test";
import { validateToolArguments } from "../server/features/mcp/services/toolSchemas.js";

const integration = process.env.QURANPEDIA_TEST === "1" ? test : test.skip;
integration("Gharib groups occurrences only by vocalized lemma", async () => {
  const { gharibVerse, gharibLemma } = await import("../server/features/quran/gharib.js");
  const entries = await gharibLemma("قَيُّوم");
  assert.equal(entries.length, 7);
  assert.deepEqual(new Set(entries.map(x => x.ref)), new Set(["2:255","3:2","20:111"]));
  assert.equal((await gharibLemma("الْقَيُّومُ")).length, 0);
  assert.equal((await gharibLemma("قوم")).length, 0);
  const phrase = (await gharibVerse("2:255")).find(x => x.text.startsWith("يعلم ما"));
  assert.ok(phrase && !phrase.lemma && !phrase.word);
  assert.ok(phrase.source.includes("الجوزي"));
});

integration("Al-Khudayri retains the fuller QuranEnc explanations and correct verse", async () => {
  const { gharibVerse } = await import("../server/features/quran/gharib.js");
  for (const [ref, fragment] of [["17:101","وَالدَّمُ"],["25:65","الدَّائِنُ"],["43:49","يُوَقِّرُونَهُ"]])
    assert.equal((await gharibVerse(ref)).filter(e => e.book === 491 && e.meaning.includes(fragment)).length, 1);
  assert.ok(!(await gharibVerse("2:78")).some(e => e.text === "بِرُوحِ الْقُدُسِ"));
  assert.ok((await gharibVerse("2:87")).some(e => e.text === "بِرُوحِ الْقُدُسِ"));
});

test("MCP ayah lookup optionally includes Gharib", () => {
  validateToolArguments("lookup_quran_ayah", {surah:2, ayah:255, include_gharib:true});
  assert.throws(() => validateToolArguments("lookup_quran_ayah", {surah:2, ayah:255, include_gharib:1}));
});

integration("Joined names and Uthmani hamza retain their lemma, alternate readings stay separate", async () => {
  const { gharibVerse, gharibLemma } = await import("../server/features/quran/gharib.js");
  assert.equal((await gharibLemma("إِلْيَاس")).filter(e => e.ref === "37:130").length, 3);
  assert.equal((await gharibVerse("2:255")).find(e => e.text === "يَؤُودُهُ")?.word, 46);
  for (const ref of ["22:51", "34:19"]) {
    const readings = (await gharibVerse(ref)).filter(e => e.book === 208);
    assert.equal(readings.length, 2);
    assert.equal(readings.filter(e => e.lemma).length, 1);
  }
});

if (process.env.QURANPEDIA_TEST === "1") test.after(async () => { await (await import("../server/db.js")).pool.end(); });
