import { dictionary, lookupDictionaryWord } from "../quran/dictionary.js";
import {
  dictionaryKey,
  dictionaryPath,
} from "../../../shared/dictionary-key.js";
import { dictionaryCommentary } from "../../../shared/dictionary-commentary.js";

export async function lookupWord(
  word: string,
  base: string,
  offset: number,
  limit: number,
) {
  if (!/[\p{L}]/u.test(dictionaryKey(word)))
    throw new Error("Provide an Arabic word or English gloss.");
  const url = (term: string) => base + dictionaryPath(term);
  const lookup = await lookupDictionaryWord(word);
  if (!lookup) {
    const candidates = await dictionary(word, false, true, offset);
    const matches = candidates.items
      .slice(0, limit)
      .map((m) => ({ ...m, canonical_url: url(m.word) }));
    const total = candidates.total ?? 0;
    const next = offset + matches.length;
    return {
      word,
      entry: null,
      matches,
      total,
      offset,
      next_offset: next < total ? next : null,
    };
  }
  const { item, referenceLabel } = lookup;
  const occurrences = item.occurrences ?? [];
  const total = occurrences.length;
  const next = offset + limit;
  const entry = {
    word: item.word,
    headword: item.headword,
    root: item.root,
    canonical_url: url(item.word),
    arabic: item.arabic,
    gloss: item.gloss,
    glosses: item.glosses,
    morphology: item.morphology,
    statistics: item.statistics,
    ...dictionaryCommentary(item),
    ayah_count: new Set(item.refs).size,
    occurrences: occurrences.slice(offset, next).map((o) => {
      const [surah, ayah] = o.ref.split(":");
      return {
        ...o,
        label: referenceLabel(surah + ":" + ayah),
        canonical_url: base + "/quran:" + surah + ":" + ayah,
      };
    }),
  };
  return {
    word,
    entry,
    matches: [],
    offset,
    total,
    next_offset: next < total ? next : null,
  };
}
