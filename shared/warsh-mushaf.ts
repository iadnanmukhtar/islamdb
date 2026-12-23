import { versePositions, verseTokens } from "./dictionary-verse.js";
import { ilYasinRef } from "./dictionary-key.js";

// Keep the Mushaf's stable word anchors. A joined word occupies one anchor,
// a split word shares one, and an omitted word has no visible button.
export function warshSlots(ref: string, body: string, count: number) {
  const slots = Array.from({length: count}, () => "");
  const anchors = slots.map((_, i) => i);
  const positions = ref === ilYasinRef ? anchors :
    versePositions(ref, "body_warsh", anchors, (left, right) => ref === "40:26" ? right : left);
  const words = verseTokens(ref, body).filter(token => /\p{Letter}/u.test(token));
  if (!count || positions.length !== words.length) return;
  positions.forEach((position, i) => {
    slots[position] += (slots[position] ? " " : "") + words[i];
  });
  return slots.filter(Boolean).join(" ") === body.trim().replace(/\s+/g, " ") ? slots : undefined;
}

export function warshPage(groups: Map<string, number[]>, verses?: Record<string, string>) {
  const text: Record<number, string> = {};
  for (const [ref, ids] of groups) {
    const slots = warshSlots(ref, verses?.[ref] || "", ids.length);
    if (!slots) return;
    ids.forEach((id, i) => { text[id] = slots[i]; });
  }
  return text;
}
