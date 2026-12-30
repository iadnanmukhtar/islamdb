import { validIrabRef } from "./irabIntegrity.js";
import { studyNotes } from "./studyNotes.js";
import { rows } from "../../db.js";

export const jadwalAlias = "irab-al-quran";
export const daasAlias = "irab-daas";
export const irabAliases = new Set([daasAlias, jadwalAlias]);
export const irabTitles = new Map([
  [daasAlias, "إعراب الدعّاس"],
  [jadwalAlias, "الجدول في إعراب القرآن الكريم"],
]);
export const irabRevision = "irab-ayah-v12";

export function irabAuthor(alias: string) {
  return alias === daasAlias ? "أحمد عبيد الدعّاس وزملاؤه" : "محمود صافي";
}

export async function irab(surah: number, ayah: number) {
  const ref = `${surah}:${ayah}`;
  const [concise] = await studyNotes("mujtaba", ref);
  return [
    ...(concise
      ? [
          {
            entryId: concise.entryId,
            noteId: concise.noteId,
            sharedCount: concise.sharedCount,
            title: "الإعراب المختصر",
            author: "أحمد الخراط" + (concise.sharedFrom ? " · من إعراب " + concise.sharedFrom : ""),
            plain: concise.content,
          },
        ]
      : []),
    ...(await irabForTab(surah, ayah, "grammar")),
  ];
}

export async function irabTarget(alias: string, surah: number, ayah: number) {
  if (!validIrabRef(surah, ayah)) return;
  const [section] = await rows(
    `SELECT s.entryId FROM quran_irab_sections s JOIN books b ON b.id=s.bookId
     WHERE b.alias=? AND s.surah=? AND s.ayah=? AND s.title<>'البلاغة'
     ORDER BY s.position LIMIT 1`,
    [alias, surah, ayah],
  );
  return `/quran:${surah}:${ayah}?tab=grammar${section ? "&entry=" + section.entryId : ""}`;
}

export async function irabForTab(surah: number, ayah: number, tab: "grammar" | "rhetoric") {
  const sections = await rows(
    `SELECT b.alias,s.id sectionId,s.entryId,s.ayah,s.title,s.content,s.notes FROM quran_irab_sections s
     JOIN books b ON b.id=s.bookId
     WHERE s.surah=? AND s.ayah=? AND s.title ${tab === "grammar" ? "<>" : "="} 'البلاغة'
     ORDER BY b.alias=? DESC,s.id`,
    [surah, ayah, daasAlias],
  );
  return sections.map(({ alias, ...section }) => ({
    ...section,
    author: irabAuthor(alias),
    title: tab === "rhetoric" ? "البلاغة · الجدول في إعراب القرآن الكريم" : section.title,
  }));
}
