import { CANONICAL_AYAH_COUNTS } from "@hadithdb/quran-review-core";

export function validIrabRef(surah: number, ayah: number) {
  return Number.isInteger(surah) && Number.isInteger(ayah) && ayah > 0 && ayah <= CANONICAL_AYAH_COUNTS[surah - 1];
}

export function irabProblem(content: string, notes: string) {
  if (!/[ء-ي]/u.test(content)) return "Enter the Arabic explanation.";
  if (/^\s*\[\^[^\]]+\]:/m.test(content)) return "Move definitions into Footnotes.";
  const refs = new Set(Array.from(content.matchAll(/\[\^([^\]\n]+)\]/g), (m) => m[1]));
  const definitions = notes
    .trim()
    .split(/(?=^\[\^[^\]]+\]:)/m)
    .filter(Boolean);
  for (const definition of definitions) {
    const label = definition.match(/^\[\^([^\]\n]+)\]:/);
    if (!label || !definition.slice(label[0].length).trim()) return "Each footnote needs a label and text.";
    if (!refs.delete(label[1])) return "Unused or duplicate footnote " + label[0];
  }
  if (refs.size) return "Missing footnote for [^" + refs.values().next().value + "].";
}

export function irabTextKey(content: string) {
  return content.trim().replace(/\s+/g, " ");
}
