// Recording IDs also distinguish narrators who transmit from two teachers.
// The Islamweb source is a review reference, not a font or a text import.
export const riwayat = [
  [1, "hafs", "Ḥafṣ", "ʿĀṣim", null],
  [25, "shubah", "Shuʿbah", "ʿĀṣim", "miw-shoubah"],
  [3, "qalun", "Qālūn", "Nāfiʿ", "miw-qaloon"],
  [2, "warsh", "Warsh", "Nāfiʿ", "miw-warsh"],
  [19, "bazzi", "al-Bazzī", "Ibn Kathīr", "miw-albazzi"],
  [28, "qunbul", "Qunbul", "Ibn Kathīr", "miw-qunbul"],
  [20, "duri-abu-amr", "al-Dūrī", "Abī ʿAmr", "miw-aldoori-aa"],
  [4, "susi", "al-Sūsī", "Abī ʿAmr", "miw-alsoosi"],
  [26, "hisham", "Hishām", "Ibn ʿĀmir", "miw-hesham"],
  [27, "ibn-dhakwan", "Ibn Dhakwān", "Ibn ʿĀmir", "miw-ibn-thakwan"],
  [13, "khalaf-hamzah", "Khalaf", "Ḥamzah", "miw-khalaf"],
  [22, "khallad", "Khallād", "Ḥamzah", "miw-khallad"],
  [15, "abu-al-harith", "Abū al-Ḥārith", "al-Kisāʾī", "miw-abu-alhareth"],
  [21, "duri-kisai", "al-Dūrī", "al-Kisāʾī", "miw-aldoori-k"],
  [29, "ibn-wardan", "Ibn Wardān", "Abī Jaʿfar", "miw-ibn-wardan"],
  [18, "ibn-jammaz", "Ibn Jammāz", "Abī Jaʿfar", "miw-ibn-jammaz"],
  [24, "ruways", "Ruways", "Yaʿqūb", "miw-ruways"],
  [23, "rawh", "Rawḥ", "Yaʿqūb", "miw-rawh"],
  [17, "ishaq", "Isḥāq", "Khalaf", "miw-ishaq"],
  [16, "idris", "Idrīs", "Khalaf", "miw-idris"],
] as const;

export type Riwayah = typeof riwayat[number][1];
export type MushafScript = "uthmani" | "indo-pak" | "warsh";
export function scriptsFor(reading: Riwayah): readonly MushafScript[] {
  if (reading === "hafs") return ["uthmani", "indo-pak"];
  if (reading === "warsh") return ["uthmani", "warsh"];
  return ["uthmani"];
}

// Edition IDs in the Quranpedia Mushaf downloads. These are independent of audio IDs.
export const textEditions: Partial<Record<Riwayah, number>> = {
  warsh: 4, bazzi: 5, "duri-abu-amr": 6, qalun: 7, qunbul: 8, shubah: 9, susi: 10,
};

// The 200-series IDs identify the compiler used for these pages, independent of review status.
export function usesCompiledEdition(reading: Riwayah, page: number) {
  return reading !== "hafs" && !textEditions[reading] && page >= 22 && page <= 581;
}

// Never treat a missing transcription as agreement with the base page.
export function pageEdition(reading: Riwayah, page: number) {
  if (!Number.isInteger(page) || page < 3 || page > 604 || reading === "hafs") return;
  const full = textEditions[reading];
  if (full) return full;
  const entry = riwayat.find(r => r[1] === reading);
  if (entry) return (usesCompiledEdition(reading,page) ? 200 : 100) + entry[0];
}
