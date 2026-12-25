// After prepare-gharib.mjs: node scripts/build-gharib.mjs review.json
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";

const { version, sha256, books, entries } = JSON.parse(readFileSync(process.argv[2], "utf8"));
// QuranEnc arabic_seraj (khadiri, 100356) retains parenthetical text
// omitted from three explanations in Quranpedia's December edition.
const supplements = new Map([
  ["17:101", ["تِسْعَ آيَاتٍ", " (أَيِ: الجَدْبُ)، وَنَقْصُ الثَّمَرَاتِ، وَالطُّوفَانُ، وَالجَرَادُ، وَالقُمَّلُ، وَالضَّفَادِعُ، وَالدَّمُ."]],
  ["25:65", ["غَرَامًا", " (وَهُوَ الدَّائِنُ) يُلَازِمُ غَرِيمَهُ."]],
  ["43:49", ["السَّاحِرُ", " (وَكَانَ السَّاحِرُ فِيهِمْ عَظِيمًا يُوَقِّرُونَهُ، وَلَمْ يَكُنْ صِفَةَ ذَمٍّ)."]],
]);
const data = entries.map(({ref, text, meaning, book, lemma, word, overlap}) => {
  const extra = book === 491 && supplements.get(ref);
  if (extra && extra[0] === text && !meaning.includes("(")) meaning += extra[1];
  return {ref, text, meaning, book, lemma, word, overlap: overlap || undefined};
});
const sources = Object.fromEntries(Object.values(books).map(({id,name,author}) => [id, name+" · "+author]));
assert.equal(sources[491].split(" · ")[0], "السراج في بيان غريب القرآن");
const payload = gzipSync(JSON.stringify(data)).toString("base64");
writeFileSync("server/features/quran/gharib.json", JSON.stringify({ version, sha256, sources, payload })+"\n");
