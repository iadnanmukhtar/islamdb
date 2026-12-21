import { dictionaryKey, dictionaryPath } from "../../../shared/dictionary-key.js";
import type { Family } from "./dictionary-lemmas.js";

const parts = ["N", "PN", "ADJ", "T", "LOC"];
const slug = (group: Family) => group.part.toLowerCase().replaceAll(" ", "-");

// Compare the corpus lemma with ordinary spelling. A candidate must also
// occur with a grammatical prefix in this very lemma, e.g. صَلَوٰة / الصلاة.
// Never infer a lemma by removing ال alone (الله).
function nominalKeys(lemma: string) {
  const normal = lemma.replace(/وٰا?$/u, "ا").replace(/وٰة$/u, "اة")
    .replace(/(?<!ى)ٰ/gu, "ا").replace(/ى(?=ّ)/gu, "ي");
  return new Set([
    dictionaryKey(normal).replace(/(?<!^)آ/gu, "ا").replace(/ءا/gu, "آ"),
    dictionaryKey(lemma),
  ]);
}

function prefixed(word: string, key: string) {
  return word.endsWith(key) && /^(?:[وف]|[وف]?(?:[بكل]|[بك]?ال|لل))$/u.test(word.slice(0, -key.length));
}

function heading(group: Family, key: string) {
  // Drop initial article assimilation only. Internal shadda is lexical.
  const headword = group.lemma.replace(/^(.[َُِ]?)ّ/u, "$1");
  const source = group.forms.get(key) ?? group.forms.get("ال" + key)
    ?? [...group.forms.values()].find(f => prefixed(f.word, key)) ?? group.forms.get(group.primary)!;
  const gloss = source.gloss.replace(/^(?:[[(]?(?:and|of|the|by|in|with|for|to|like|so)[\])]?[ ]+)+/iu, "");
  return { word: key, headword, gloss: gloss || source.gloss };
}

export function nominalPages(groups: Iterable<Family>, byWord: Map<string, Family[]>, reserved: Set<string>) {
  const owners = new Map<string, Family[]>();
  for (const group of groups) {
    for (const key of nominalKeys(group.lemma)) {
      if (!key || !/^[ء-غف-ي]+$/u.test(key)) continue;
      const list = owners.get(key) ?? [];
      list.push(group);
      owners.set(key, list);
    }
  }
  const pages = new Map<string, Family[]>();
  const assigned = new Set<Family>();
  for (const [key, list] of owners) {
    // Only readings of one vocalized lemma may share a new base URL.
    if (list.some(g => g.lemma !== list[0].lemma || !parts.includes(g.pos) || assigned.has(g))) continue;
    const existing = byWord.get(key);
    if (existing || reserved.has(key)) {
      // A bare form may already lead to this very reading (e.g. صلاة).
      // Never displace another spelling, a sense URL or an import alias.
      if (existing?.length !== 1 || !list.includes(existing[0]) ||
          !existing[0].forms.has(key) || existing[0].primary === key) continue;
    }
    if (!list.some(g => [...g.forms.keys()].some(word => prefixed(word, key)))) continue;
    list.sort((a, b) => Number(b === existing?.[0]) - Number(a === existing?.[0]) ||
      parts.indexOf(a.pos) - parts.indexOf(b.pos));
    pages.set(key, list);
    for (const [i, group] of list.entries()) {
      assigned.add(group);
      group.heading = heading(group, key);
      // Keep the original primary and slug for imports and incoming links.
      group.path = dictionaryPath(key) + (i ? "/" + slug(group) : "");
    }
  }
  // A copied heading such as إِسْلَٰم must resolve before removing the
  // dagger alif, which would otherwise turn it into a different key.
  for (const list of [...pages.values()]) {
    const { headword, word } = list[0].heading!;
    if (dictionaryKey(headword) !== word && /\p{M}/u.test(headword))
      pages.set(headword, list);
  }
  return pages;
}
