import { gunzipSync } from "node:zlib";
import dump from "./gharib.json" with { type: "json" };
import type { GharibEntry } from "../../../shared/gharib.js";

function index() {
  const verses = new Map<string, GharibEntry[]>();
  const lemmas = new Map<string, GharibEntry[]>();
  const data: GharibEntry[] = JSON.parse(gunzipSync(Buffer.from(dump.payload, "base64")).toString());
  for (const entry of data) {
    entry.source = dump.sources[String(entry.book) as keyof typeof dump.sources];
    if (!verses.has(entry.ref)) verses.set(entry.ref, []);
    verses.get(entry.ref)!.push(entry);
    if (!entry.lemma) continue;
    const key = entry.lemma.normalize("NFC");
    if (!lemmas.has(key)) lemmas.set(key, []);
    lemmas.get(key)!.push(entry);
  }
  return { verses, lemmas };
}

let cache: ReturnType<typeof index> | undefined;
export function gharibVerse(ref: string) {
  return (cache ??= index()).verses.get(ref) ?? [];
}
export function gharibLemma(lemma: string) {
  return (cache ??= index()).lemmas.get(lemma.normalize("NFC")) ?? [];
}
