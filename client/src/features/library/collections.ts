export const collections = [
  ["mushaf", "Mushaf", "Quran mushafs", "Read the Mushaf in different editions and scripts."],
  ["tafsir", "Tafsir", "Tafsir books", "Read tafsir in Arabic and English."],
  ["translation", "Translations", "Quran translations", "Find English translations of the Quran by century, translator, and publication date."],
  ["hadith", "Hadith", "Hadith books", "Browse hadith collections with Arabic texts, English translations, and references."],
  ["sharh", "Sharḥ", "Hadith explanations", "Find a sharh by the hadith collection it explains."],
  ["history", "History & Sirah", "History books", "Read about Islamic history and the life of the Prophet ﷺ."],
] as const;
export function catalogPath(collection: string) {
  const version = collection === "mushaf" ? 5 : collection === "tafsir" ? 3 : 2;
  return "/catalog/" + collection + "?v=" + version;
}
export function activeCollection(query: string) {
  const params = new URLSearchParams(query);
  const type = params.get("tab") || params.get("type");
  return (
    collections.find(([key]) => params.has(key)) ||
    collections.find(
      ([key]) =>
        key ===
        (type === "sirah"
          ? "history"
          : type === "trans"
            ? "translation"
            : type === "quran"
              ? "mushaf"
              : type),
    ) ||
    collections[3]
  );
}
