import { dictionaryKey } from "./dictionary-key.js";

// Compare a suspected join only. These spelling adjustments must never
// change the stored Arabic, the plain dictionary keys or other lookups.
function joinedSpelling(text: string) {
  return dictionaryKey(
    text.replaceAll("ىٰ", "ى").replaceAll("ٰ", "ا").replaceAll("وُۥ", "وو"),
  )
    .replaceAll("آ", "ا")
    .replaceAll(" ", "");
}

function joinedLength(
  ref: string,
  text: string,
  parts: string[],
  start: number,
) {
  const pair = parts.slice(start, start + 2).join(" ");
  if (
    ref === "20:94" &&
    dictionaryKey(text) === "يبنؤم" &&
    parts.slice(start, start + 3).join(" ") === "يا ابن أم"
  )
    return 3;
  if (ref === "72:16" && dictionaryKey(text) === "وألو" && pair === "وأن لو")
    return 2;
  // The Uthmani corpus joins the vocative, ها أنتم and four tokens
  // that contain a literal space. Require both words to match together.
  if (
    start + 1 < parts.length &&
    (parts[start] === "يا" ||
      parts[start] === "ويا" ||
      pair === "ها أنتم" ||
      text.trim().includes(" ")) &&
    joinedSpelling(text) === joinedSpelling(pair)
  )
    return 2;
  return 1;
}

export function alignDictionaryVerse(
  ref: string,
  tokens: { text: string }[],
  plain: string,
) {
  let body = dictionaryKey(plain);
  if (ref.endsWith(":1") && ref !== "1:1" && ref !== "9:1")
    body = body.replace(/^بسم الله الرحمن الرحيم /, "");
  const parts = body.split(/\s+/).filter(Boolean);
  if (parts.length === tokens.length) return { parts, keys: parts };
  const keys: string[] = [];
  let start = 0;
  for (const { text } of tokens) {
    const length = joinedLength(ref, text, parts, start);
    if (start + length > parts.length) return { parts };
    keys.push(parts.slice(start, start + length).join(" "));
    start += length;
  }
  // Never apply a partial alignment. A new unexplained split needs review.
  return start === parts.length ? { parts, keys } : { parts };
}
