import { dictionaryKey } from "./dictionary-key.js";

// Alternate Arabic text includes an extra opening before the first ayah.
// The opening at 1:1 belongs to the ayah itself.
export function dictionaryVerseBody(ref: string, body: string) {
  if (!ref.endsWith(":1") || ref === "1:1" || ref === "9:1") return body;
  const opening = body.match(/^(?:\S+\s+){4}/)?.[0];
  return opening && dictionaryKey(opening) === "بسم الله الرحمن الرحيم"
    ? body.slice(opening.length)
    : body;
}

// Corpus positions count whitespace-separated Uthmani words. Map the
// exceptional joins and splits once for both highlighting and word lookup.
export function versePositions<T>(
  ref: string,
  field: string,
  positions: T[],
  combine: (left: T, right: T) => T,
) {
  if (!positions.length || field === "body") return positions;
  if (ref === "72:16") return [positions[0], ...positions]; // وأن لو
  const join = (i: number) =>
    positions.length <= i + 1
      ? positions
      : [
          ...positions.slice(0, i),
          combine(positions[i], positions[i + 1]),
          ...positions.slice(i + 2),
        ];
  if (field === "body_indopak" && ref === "37:130") return join(2);
  if (field === "body_warsh") {
    if (ref === "15:7" || ref === "36:22") return join(0);
    if (ref === "27:20") return join(3);
    if (ref === "40:26") return join(12);
    if (ref === "57:24") return positions.filter((_, i) => i !== 9);
  }
  return positions;
}

export function verseHighlights(
  ref: string,
  field: string,
  positions: boolean[],
) {
  return versePositions(ref, field, positions, (left, right) => left || right);
}
