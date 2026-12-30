export const hasArabic = (text: string) => /\p{Script=Arabic}/u.test(text);
export const normalizeDigits = (text: string) =>
  text.replace(/[٠-٩۰-۹]/gu, (d) => String(d.charCodeAt(0) & 15));
export function normalizeCommand(text: string) {
  return normalizeDigits(text)
    .toLowerCase()
    .replace(/[آأإٱ]/g, "ا")
    .replace(/[\u0640\u064b-\u065f\u0670]/gu, "");
}
// Isolate the leading slash from the surrounding RTL sentence. These controls
// are for display only and never go into the editor or a source query.
export function showArabic(text: string) {
  return text.replace(/\/[^\s]+/g, (command) => "\u2066" + command + "\u2069");
}

export async function arabicLayout() {
  const keyboard = (
    navigator as Navigator & {
      keyboard?: { getLayoutMap: () => Promise<ReadonlyMap<string, string>> };
    }
  ).keyboard;
  try {
    const map = await keyboard?.getLayoutMap();
    if (map?.get("KeyA")) return hasArabic(map.get("KeyA")!);
  } catch {
    /* Embedded browsers may restrict keyboard layout access. */
  }
}

export const arabicMessages: Record<string, string> = {
  "Searching…": "جارٍ البحث…",
  "Inserting…": "جارٍ الإدراج…",
  "No matches": "لا توجد نتائج",
  "Search unavailable. Try again.": "تعذّر البحث. حاول مرة أخرى.",
  "Could not insert this reference. Check the source and try again.":
    "تعذّر الإدراج. تحقّق من المرجع وحاول مرة أخرى.",
  "Press Enter to search Help": "اضغط Enter للبحث في المساعدة",
  "Searching guides…": "جارٍ البحث في الأدلة…",
  "Some guides are unavailable.": "بعض الأدلة غير متاحة.",
};
