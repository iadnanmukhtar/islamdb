import { rows } from "../../db.js";
import type { GharibEntry } from "../../../shared/gharib.js";
import { studyNotes } from "./studyNotes.js";

async function glossary(value: string, byLemma: boolean): Promise<GharibEntry[]> {
  const entries = await studyNotes("gharib", value, byLemma);
  return entries.map(({ content, meta, ...entry }) => ({ ...entry, meaning: content }));
}

export const gharibVerse = (ref: string) => glossary(ref, false);
export const gharibLemma = (lemma: string) => glossary(lemma, true);

// Search needs all lemma meanings, but not the per-verse reader metadata.
export async function gharibSearchEntries() {
  const entries = await rows(`SELECT l.lemma,l.surah,l.ayah,l.details,n.content
    FROM quran_study_links l JOIN quran_study_notes n ON n.id=l.noteId
    WHERE l.dataset='gharib' AND l.lemma IS NOT NULL
    ORDER BY l.lemma,l.surah,l.ayah,l.position`);
  const groups = new Map<string, GharibEntry[]>();
  for (const { lemma, surah, ayah, details, content } of entries) {
    const group = groups.get(lemma) ?? [];
    group.push({ ...details, ref: surah + ":" + ayah, meaning: content });
    groups.set(lemma, group);
  }
  return groups;
}
