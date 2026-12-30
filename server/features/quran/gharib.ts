import type { GharibEntry } from "../../../shared/gharib.js";
import { studyNotes } from "./studyNotes.js";

async function glossary(value: string, byLemma: boolean): Promise<GharibEntry[]> {
  const entries = await studyNotes("gharib", value, byLemma);
  return entries.map(({ content, meta, ...entry }) => ({ ...entry, meaning: content }));
}

export const gharibVerse = (ref: string) => glossary(ref, false);
export const gharibLemma = (lemma: string) => glossary(lemma, true);
