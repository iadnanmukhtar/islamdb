import { dictionaryKey, foldHamzah } from "../../../shared/dictionary-key.js";

export type Anchor = { ref: string; text: string; alt?: string };
const digits = "٠١٢٣٤٥٦٧٨٩";
const key = (text: string) => dictionaryKey(text).replace(/[^\p{Letter}]/gu, "");
const loose = (text: string) => foldHamzah(text).replace(/ى/g, "ي");

// This is a concordance only. A matching quotation is not evidence for
// attributing a reading to any narrator, or for modifying the base text.
export function pageConcordance(words: Anchor[]) {
  const forms = words.map(w => [...new Set([key(w.text), key(w.text.replace(/ٰ/g, "ا")), key(w.alt || "")].filter(Boolean))]);
  return (line: string) => {
    const queries = [];
    let offset = 0;
    let ayahs: number[] = [];
    for (const match of line.matchAll(/\(([^()]*)\)/gu)) {
      const before = line.slice(offset, match.index);
      offset = match.index + match[0].length;
      const numbered = before.match(/([٠-٩0-9]+(?:\s*[،,]\s*[٠-٩0-9]+)*)\s*[-ـ–.:]*\s*$/u);
      if (numbered) ayahs = numbered[1].replace(/[٠-٩]/g, n => String(digits.indexOf(n))).split(/[،,]/).map(Number);
      for (const quote of match[1].split(/\s*[-–]\s*|\s+ـ+\s+/u)) {
        const target = key(quote);
        if (!target) continue;
        const exact: string[][] = [], approximate: string[][] = [];
        for (let i=0; i<words.length; i++) {
          if (ayahs.length && !ayahs.includes(Number(words[i].ref.split(":")[1]))) continue;
          let prefixes = [""];
          for (let j=i; j<words.length && prefixes.length; j++) {
            const joined: string[] = [];
            for (const prefix of prefixes) for (const form of forms[j]) {
              const candidate = prefix + form;
              if (loose(candidate) === loose(target)) {
                const refs = words.slice(i, j+1).map(word => word.ref);
                (candidate === target ? exact : approximate).push(refs);
              } else if (loose(target).startsWith(loose(candidate))) joined.push(candidate);
            }
            prefixes = [...new Set(joined)];
          }
        }
        const hits = [...new Map((exact.length ? exact : approximate).map(refs => [refs.join(), refs])).values()];
        queries.push({quote, ayahs, match: !hits.length ? "unmatched" : hits.length > 1 ? "multiple" :
          exact.length ? "normalized" : "approximate", hits});
      }
    }
    return queries;
  };
}
