// Copied RTL text can include invisible direction controls. Keep the
// original spelling, diacritics, punctuation and explicit search syntax.
export function cleanSearchQuery(query: string) {
  return query.replace(/\p{Bidi_Control}/gu, "").trim();
}

export function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed\u08f0-\u08f2]/gu, "")
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/ة/gu, "ه");
}

export function searchTerms(query: string): string[] {
  return normalize(query).match(/[\p{L}\p{N}]+/gu) || [];
}

export function matchesSearchTerm(normalizedWord: string, terms: string[]) {
  return terms.some(term => normalizedWord.includes(term));
}
