export const collections = [
  ["mushaf", "Mushaf", "Quran Mushafs", "Browse Quran mushaf editions and scripts."],
  ["tafsir", "Tafsir", "Tafsir Books", "Browse Quran tafsir books and explanations in Arabic and English."],
  ["translation", "Translations", "Quran Translations", "Browse English Quran translations by century, translator, and publication date."],
  ["hadith", "Hadith", "Hadith Books", "Browse hadith collections with Arabic texts, English translations, and references."],
  ["sharh", "Sharḥ", "Hadith Explanations", "Browse hadith commentary books grouped by the hadith collection they explain."],
  ["history", "History & Sirah", "History Books", "Browse Islamic history and Prophetic biography books."],
] as const;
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
