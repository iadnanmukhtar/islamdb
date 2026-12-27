// Copied RTL text can include invisible direction controls. Keep the
// original spelling, diacritics, punctuation and explicit search syntax.
export function cleanSearchQuery(query: string) {
  return query.replace(/\p{Bidi_Control}/gu, "").trim();
}
