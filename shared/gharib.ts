import { dictionaryKey } from "./dictionary-key.js";

export function gharibKey(text: string) {
  return dictionaryKey(text).replace(/[\p{P}\s]+/gu, " ").trim();
}

export type GharibEntry = {
  ref: string;
  text: string;
  meaning: string;
  book: number;
  source: string;
  lemma?: string;
  word?: number;
  overlap?: boolean;
  path?: string;
  entryId?: string;
  noteId?: string;
};
