// Numeric original-book headings and Quran canonical URLs are independent of the Hadith taxonomy.
export function canonicalHadithPath(path: string) {
  return /^\/(?:index(?:[:/]|$)|[^/]+\/canonical(?:\/|$))/i.test(path.split("?")[0]);
}
