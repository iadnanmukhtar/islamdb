import { rows } from "../../db.js";
import type { GharibEntry } from "../../../shared/gharib.js";

async function index() {
  const verses = new Map<string, GharibEntry[]>();
  const lemmas = new Map<string, GharibEntry[]>();
  const records = await rows("SELECT reference,payload FROM quranpedia_records WHERE dataset='gharib'");
  const sources = records.find(row => row.reference === "@")?.payload.sources;
  const order = new Intl.Collator("en", { numeric:true });
  records.sort((a,b) => order.compare(a.reference,b.reference));
  for (const {reference:ref,payload} of records) {
    if (ref === "@") continue;
    const entries = (payload as GharibEntry[]).map(e => ({ ...e, ref, source: sources[e.book] }));
    verses.set(ref, entries);
    for (const entry of entries) {
      if (!entry.lemma) continue;
      const key = entry.lemma.normalize("NFC");
      if (!lemmas.has(key)) lemmas.set(key, []);
      lemmas.get(key)!.push(entry);
    }
  }
  return { verses, lemmas };
}

let cache: ReturnType<typeof index> | undefined;
function glossary() {
  return cache ??= index().catch(error => { cache = undefined; throw error; });
}
export async function gharibVerse(ref: string) {
  return (await glossary()).verses.get(ref) ?? [];
}
export async function gharibLemma(lemma: string) {
  return (await glossary()).lemmas.get(lemma.normalize("NFC")) ?? [];
}
