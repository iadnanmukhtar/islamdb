export const collections = [
  ["mushaf", "Mushaf", "Quran Mushafs"],
  ["tafsir", "Tafsir", "Tafsir Books"],
  ["translation", "Translations", "Quran Translations"],
  ["hadith", "Hadith", "Hadith Books"],
  ["sharh", "Sharḥ", "Hadith Explanations"],
  ["history", "History & Sirah", "History Books"],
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
