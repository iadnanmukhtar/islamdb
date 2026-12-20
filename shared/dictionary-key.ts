export function dictionaryKey(s: string) {
  return s
    .normalize("NFC")
    .replace(/ٱ/g, "ا")
    .replace(/[ـ\p{M}\u06d6-\u06ed]/gu, "")
    .trim()
    .toLowerCase();
}
// In these three corpus records the gloss and grammar belong to the verb.
// Keep the original phrases as lookup aliases, never as index entries.
export function dictionaryHeadword(word: string) {
  return word.replace(/^ما (سمعه|تبين|جاءك)$/u, "$1");
}
export const dictionaryPath = (word: string) =>
  "/quran/dictionary/" + encodeURIComponent(dictionaryHeadword(word));

export const dictionaryAlphabet = "ءابتثجحخدذرزسشصضطظعغفقكلمنهوي";

// Keep hamzah (including maddah) separate from plain alif and alif waṣl.
export function dictionaryInitial(word: string) {
  const initial = word.normalize("NFC").charAt(0);
  if (/[أإآ]/u.test(initial)) return "ء";
  return initial === "ٱ" ? "ا" : initial;
}

type CorpusToken = { text: string; simple?: string };
const vocalizedForm = (text: string) => text.trim().normalize("NFC");

type AliasMap = Map<string, string | null>;
function recordAlias(map: AliasMap, raw: string, word: string) {
  const previous = map.get(raw);
  // A spelling shared by different words must never resolve by row order.
  map.set(raw, previous === undefined || previous === word ? word : null);
}

// Fused vocatives and هاأنتم have their own entries (e.g. ياآدم).
function entryKey(token: CorpusToken, simple: string) {
  return !token.text.includes(" ") && /^(?:و?يا |ها أنتم$)/u.test(simple)
    ? simple.replaceAll(" ", "")
    : dictionaryHeadword(simple);
}

export function corpusAliases(tokens: CorpusToken[]) {
  const plain: AliasMap = new Map();
  const vocalized: AliasMap = new Map();
  for (const t of tokens) {
    if (!t.simple) continue;
    const word = entryKey(t, t.simple);
    recordAlias(plain, dictionaryKey(t.text), word);
    if (word !== t.simple) recordAlias(plain, t.simple, word);
    recordAlias(vocalized, vocalizedForm(t.text), word);
  }

  function resolve<T>(words: Map<string, T>, query: string) {
    const form = vocalizedForm(query.slice(0, 100));
    const term = dictionaryKey(form);
    if (!term) return;
    // Stripping marks from مَٰلِكِ produces a different valid key, ملك.
    // Only prefer the corpus spelling when the input supplied those marks.
    const match = form !== term && vocalized.get(form);
    if (match && words.has(match)) return words.get(match);
    return (
      words.get(dictionaryHeadword(term)) ?? words.get(plain.get(term) || "")
    );
  }
  return { plain, vocalized, resolve };
}

export function corpusKey(
  t: CorpusToken,
  aliases: ReturnType<typeof corpusAliases>,
) {
  if (t.simple) return entryKey(t, t.simple);
  const raw = dictionaryKey(t.text);
  return (
    aliases.vocalized.get(vocalizedForm(t.text)) ||
    aliases.plain.get(raw) ||
    raw
  );
}

export const dictionaryRevision = "quran-dictionary-v5";
export function dictionaryResource(path: string) {
  return /^\/(?:catalog\/tafsir|reader\/quran\/(?:dictionary|settings\/tafsirs|study-words|corpus(?:-chapter)?|ayah-study\/\d+\/\d+\/words|page-data|page-batch))(?:[/?]|$)/.test(
    path,
  );
}
