export const quranSources = ["quran", "tafsir", "translations"];

export const studyTypes = {
  grammar: "Grammar",
  rhetoric: "Rhetoric",
  qiraat: "Qiraat",
  gloss: "Gloss",
  abrogation: "Abrogation",
} as const;

export function studyLabel(category: string) {
  return Object.hasOwn(studyTypes, category) ? studyTypes[category as keyof typeof studyTypes] : undefined;
}

export function studyFilter(value: string) {
  if (value === "ayah_study") return 'corpus = "ayah_study"';
  const category = value.startsWith("study-") && value.slice(6);
  if (category && studyLabel(category))
    return '(corpus = "ayah_study" AND category = ' + JSON.stringify(category) + ")";
}
