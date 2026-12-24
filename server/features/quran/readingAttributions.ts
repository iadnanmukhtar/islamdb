import { readingNames } from "../../../shared/reading-names.js";

// Only replace complete attributions before a colon. A name such as خلف or روح
// may be an ordinary word in a quotation or in the explanation that follows.
const bare = (text: string) => text.replace(/[ً-ْ]/gu, "").trim();
const keys = new Map(Object.entries(readingNames)
  .filter(([key]) => !key.startsWith("mushaf-"))
  .map(([key, name]) => [bare(name), key]));

export function vocalizeAttribution(line: string, names: Record<string, string>) {
  const end = line.indexOf(":");
  if (end < 1) return line;
  // The waw in Ibn Wardān belongs to the name.
  const pieces = bare(line.slice(0, end)).split(/\s+و(?!ردان)\s*/u);
  const labels = pieces.map(part => {
    const key = keys.get(part);
    return key && names[key];
  });
  if (!labels.every(Boolean)) return line;
  return labels.join(" وَ") + line.slice(end);
}
