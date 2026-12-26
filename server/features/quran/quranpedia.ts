import { required, rows } from "../../db.js";

export type PageNotes = { page: number; sourcePage: number; farsh: string[]; usul: string[] };

// The reserved @ row carries attribution and version for the same import.
export async function sourceRecords<T>(dataset: string, ref?: string): Promise<Record<string,T>> {
  const result = await rows(
    "SELECT reference,payload FROM quranpedia_records WHERE dataset=?" +
      (ref === undefined ? "" : " AND reference=?"),
    ref === undefined ? [dataset] : [dataset,ref],
  );
  return Object.fromEntries(result.filter(r => r.reference !== "@").map(r => [r.reference,r.payload]));
}

export async function sourceEntry<T>(dataset: string, ref: string) {
  return required(await optionalSourceEntry<T>(dataset, ref));
}

export async function optionalSourceEntry<T>(dataset: string, ref: string) {
  const [entry] = await rows(`SELECT r.payload, m.payload AS meta FROM quranpedia_records r
    JOIN quranpedia_records m ON m.dataset=r.dataset AND m.reference='@'
    WHERE r.dataset=? AND r.reference=?`, [dataset,ref]);
  return entry && { data: entry.payload as T, meta: entry.meta };
}
