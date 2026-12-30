import { rows } from "../../db.js";
export const studyDatasets = ["gharib", "rhetoric", "mujtaba", "abrogation"] as const;
export type StudyDataset = (typeof studyDatasets)[number];

export function studyProblem(dataset: string, content: string) {
  if (!/[ء-ي]/u.test(content)) return "Enter Arabic text.";
  if (dataset !== "abrogation") return;
  if (/<[^>]*>/.test(content)) return "Use Arabic text without HTML.";
  if (/﴿|﴾|\[\[|\]\]/.test(content.replace(/﴿[^﴿﴾]+﴾|\[\[.+?\]\]/g, "")))
    return "Check the ayah and reference brackets.";
}

export async function studyNotes(dataset: StudyDataset, value: string, byLemma = false) {
  const data = await rows(
    `SELECT n.id noteId,n.content,n.meta,l.surah,l.ayah,l.entryId,l.details,
 (SELECT COUNT(*) FROM quran_study_links x WHERE x.noteId=n.id) sharedCount
 FROM quran_study_links l JOIN quran_study_notes n ON n.id=l.noteId
 WHERE l.dataset=? AND ${byLemma ? "l.lemma=?" : "l.surah=? AND l.ayah=?"}
 ORDER BY l.surah,l.ayah,l.position`,
    [dataset, ...(byLemma ? [value.normalize("NFC")] : value.split(":"))],
  );
  return data.map((r) => ({
    ...r.details,
    ref: r.surah + ":" + r.ayah,
    noteId: r.noteId,
    entryId: r.entryId,
    sharedCount: Number(r.sharedCount),
    content: r.content,
    meta: r.meta,
  }));
}

export const rhetoricKey = (text: string) =>
  text
    .trim()
    .replace(/^\*\s*/, "")
    .replace(/\s+/g, " ");
