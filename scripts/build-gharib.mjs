import { publish, groupGloss } from "./store-quranpedia.ts";
import assert from "node:assert/strict";

export async function buildGloss({version, sha256, books, entries}) {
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
  await publish("gharib", { version, sha256, sources }, groupGloss(data));
}
