export function dictionaryKey(s: string) {
  return s
    .normalize("NFC")
    .replace(/ٱ/g, "ا")
    .replace(/[ـ\p{M}\u06d6-\u06ed]/gu, "")
    .trim()
    .toLowerCase();
}

// For matching only. Corpus identities, canonical URLs and index letters
// must still distinguish, for example, أن from إن.
export function foldHamzah(key: string) {
  return key
    .replace(/ءا|[أإآٱ]/gu, "ا")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي");
}

export const ilYasin = "إل ياسين";
export const ilYasinRef = "37:130";
export const ilYasinHeadword = "إِلْ يَاسِينَ";

export function isIlYasin(key: string) {
  return /^ال\s*ياسين$/u.test(foldHamzah(key));
}

// Only these two standalone source entries describe the same token at
// 37:130. Keep the original records available for merging and old URLs.
export const ilYasinFragments = ["إل", "ياسين"];

export function dictionaryLookupKey(query: string) {
  const term = dictionaryKey(query);
  return isIlYasin(term) || ilYasinFragments.includes(term) ? ilYasin : term;
}
// In these three corpus records the gloss and grammar belong to the verb.
// Keep the original phrases as lookup aliases, never as index entries.
export function dictionaryHeadword(word: string) {
  return word.replace(/^ما (سمعه|تبين|جاءك)$/u, "$1");
}
export const dictionaryPath = (word: string) =>
  "/quran/dictionary/" + encodeURIComponent(dictionaryHeadword(word));

// The canonical word and sense identify a page. Each source spelling on
// that page retains its own fields, even when two forms share a paragraph.
export const dictionaryEditId = (path: string) =>
  decodeURIComponent(path.slice("/quran/dictionary/".length)).replace("/", ":");
export const validDictionaryEditId = (id: string) =>
  /^[\p{Script=Arabic}ّ ]{1,128}(?::[a-z0-9-]{1,80})?$/u.test(id);
export const dictionaryEditField = (word: string, section: string, index: number) =>
  word + ":" + section + ":" + index;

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

  function resolve<T>(words: Map<string, T>, query: string, variants?: T[]) {
    const form = vocalizedForm(query.slice(0, 100));
    const term = dictionaryKey(form);
    if (!term) return;
    // Stripping marks from مَٰلِكِ produces a different valid key, ملك.
    // Only prefer the corpus spelling when the input supplied those marks.
    const match = form !== term && vocalized.get(form);
    if (match && words.has(match)) return words.get(match);
    const exact = words.get(dictionaryHeadword(term));
    if (exact !== undefined) return exact;
    // Prefer a unique spelling match over a lossy Uthmani alias. For
    // example, الى must reach إلى before considering the alias for اللائي.
    if (variants?.length) return variants.length === 1 ? variants[0] : undefined;
    return words.get(plain.get(term) || "");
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

export const dictionaryRevision = "quran-dictionary-v16";
export function dictionaryResource(path: string) {
  return /^\/(?:catalog\/tafsir|reader\/quran\/(?:reading-names|dictionary|script\/warsh|text\/warsh\/9|settings\/tafsirs|study-words|corpus(?:-chapter)?|ayah-study\/\d+\/\d+\/(?:words|counts|gharib|grammar)|page-data|page-batch))(?:[/?]|$)/.test(
    path,
  );
}
