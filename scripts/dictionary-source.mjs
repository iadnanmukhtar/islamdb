import { latinReferenceDigits } from "../shared/dictionary-commentary.ts";

// The corpus and the dictionary use different spellings at these exact
// positions. Never fold ي/ى or drop prefixes globally (ويحيى is a name).
const spellings = new Map([
  ["تحيي", ["تحي", "2:260"]],
  ["وأحيي", ["وأحي", "3:49"]],
  ["ياويلتى", ["ياويلتا", "5:31", "11:72", "25:28"]],
  ["ياأسفى", ["ياأسفا", "12:84"]],
  ["الزنى", ["الزنا", "17:32"]],
  ["ياابنأم", ["يبنؤم", "20:94"]],
  ["ويحيي", ["ويحي", "30:19"]],
  ["لمحيي", ["لمحي", "30:50", "41:39"]],
  ["إل ياسين", ["ياسين", "37:130"]],
  ["ياحسرتى", ["ياحسرتا", "39:56"]],
  ["بأييكم", ["بأيكم", "68:6"]],
  ["وأن لو", ["وألو", "72:16"]],
]);

export const sourceWord = (word) => spellings.get(word)?.[0] ?? word;
export function verifySourceReferences(word, statistics) {
  const spelling = spellings.get(word);
  if (!spelling) return;
  const refs = spelling.slice(1);
  if (
    statistics[0] !== "مرات الورود " + refs.length ||
    !latinReferenceDigits(statistics[2] || "").endsWith(" " + refs[0]) ||
    (refs.length > 1 &&
      !latinReferenceDigits(statistics[3] || "").endsWith(" " + refs.at(-1)))
  )
    throw Error(
      "Unexpected dictionary references for " + word + ": " + statistics,
    );
}
