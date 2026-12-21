import {
  dictionaryHeadword,
  dictionaryKey,
  dictionaryPath,
  foldHamzah,
  ilYasin,
} from "../../../shared/dictionary-key.js";
import { dictionaryCommentary } from "../../../shared/dictionary-commentary.js";
import {
  describeGrammar,
  type CorpusAnalysis,
} from "../../../shared/dictionary-corpus.js";
import type { WordDetail } from "./dictionary.js";
import { nominalPages } from "./dictionary-nominals.js";
import { verbHeading } from "./dictionary-verbs.js";

export type Token = {
  id?: number;
  word: number;
  surah: number;
  ayah: number;
  text: string;
  simple?: string;
  meaning_en: string;
  root: string | null;
  lemma?: string | null;
  stem: string;
  pos: string;
  grammar_stem: string;
  parts_of_speech: string;
  vocative?: string | null;
};

type Form = { word: string; headword: string; gloss: string; count: number };
export type Family = {
  lemma: string;
  root: string;
  pos: string;
  part: string;
  slug: string;
  path: string;
  forms: Map<string, Form>;
  sources?: string[];
  primary: string;
  heading?: Pick<Form, "word" | "headword" | "gloss">;
  refs: string[];
  occurrences: { ref: string; meaning_en: string; word: string }[];
  analyses: Map<string, CorpusAnalysis>;
};

const clean = (s: string) =>
  s
    .normalize("NFC")
    .replaceAll("ࣲ", "ٍ")
    .replaceAll("ࣱ", "ٌ")
    .replaceAll("ࣰ", "ً")
    .replace(/[\u06d6-\u06dc\u06df-\u06ed]/gu, "");

// A shadda can distinguish a lemma from another attested word (ظلّل vs
// ظُلَل). Keep it for this lookup only. Initial assimilation belongs to the
// preceding word. Preserve the distinction between علّم and عَلَّٰم while
// the dagger alif in e.g. سَوَّىٰ adds no extra letter.
const markedKey = (s: string) =>
  s.normalize("NFC").replace(/(?<!ى)ٰ/gu, "ا")
    .split("ّ").map(dictionaryKey).join("ّ").replace(/^(.)ّ/u, "$1");

// Keep ambiguous names unresolved regardless of the order of corpus rows.
function recordName(map: Map<string, Family | null>, name: string, family: Family | null) {
  const previous = map.get(name);
  map.set(name, previous === undefined || previous === family ? family : null);
}

export function createFamilies() {
  const byId = new Map<number, Family>();
  const groups = new Map<string, Family>();
  const byWord = new Map<string, Family[]>();
  const vocalized = new Map<string, Family | null>();
  const names = new Map<string, Family | null>();
  const marked = new Map<string, Family | null>();
  const citations = new Map<string, Family | null>();
  const verbs = new Map<string, Family[]>();
  const headingGroups: Family[] = [];

  function markedFamily(query: string) {
    if (!query.includes("ّ")) return;
    const exact = citations.get(clean(query));
    if (exact) return exact;
    const name = markedKey(query);
    return marked.get(marked.has(name) ? name : foldHamzah(name));
  }

  function add(word: string, t: Token) {
    const lemma = t.lemma?.normalize("NFC") || "";
    const pos = t.pos || "";
    // A missing lemma never connects two spellings. Do not strip vowels
    // from a lemma or use the shared root as its identity.
    const id = JSON.stringify([lemma || null, pos, lemma ? null : word]);
    let group = groups.get(id);
    if (!group) {
      const part = describeGrammar(pos, "").part;
      const heading = pos === "V" && verbHeading(lemma, t.root);
      group = {
        lemma,
        root: "",
        pos,
        part,
        slug: "",
        path: "",
        forms: new Map(),
        primary: word,
        heading: heading ? { ...heading, word: markedKey(heading.headword) } : undefined,
        refs: [],
        occurrences: [],
        analyses: new Map(),
      };
      groups.set(id, group);
    }
    if (!group.root && t.root) group.root = t.root.replaceAll(" ", "");
    const headword = clean(t.text.replace(/^مَا /u, ""));
    const original = clean(t.text);
    recordName(vocalized, original, group);
    if (headword !== original) recordName(vocalized, headword, group);
    let form = group.forms.get(word);
    if (!form) {
      form = { word, headword, gloss: t.meaning_en, count: 0 };
      group.forms.set(word, form);
      const choices = byWord.get(word) ?? [];
      choices.push(group);
      byWord.set(word, choices);
    }
    form.count++;
    const ref = t.surah + ":" + t.ayah;
    if (t.id != null) byId.set(t.id, group);
    group.refs.push(ref);
    group.occurrences.push({
      ref: ref + ":" + t.word,
      meaning_en: t.meaning_en,
      word,
    });
    if (t.stem && pos) {
      // At 37:130 the source parser left the second part in grammar_stem
      // ("yaAsiyna PN GEN"). The unprefixed proper name spans both parts.
      const joined = word === ilYasin && t.grammar_stem.startsWith("yaAsiyna ");
      const stem = joined ? headword : clean(t.stem);
      const segments = joined ? stem : clean(t.parts_of_speech || t.stem);
      const key = JSON.stringify([stem, t.root, t.grammar_stem, segments]);
      const prev = group.analyses.get(key);
      if (prev) prev.count++;
      else
        group.analyses.set(key, {
          lemma: lemma || null,
          root: t.root,
          pos,
          stem,
          segments,
          grammar: t.grammar_stem,
          ref,
          label: ref,
          count: 1,
        });
    }
    return group;
  }

  let pages = new Map<string, Family[]>();
  function finish(reserved: Iterable<string> = []) {
    // Reserve other lemmas and actual Quran spellings before selecting any
    // new URLs. Ambiguous marked spellings keep their existing sense routes.
    const owners = new Map<string, Family | null>();
    function reserve(text: string, owner: Family | null) {
      if (!text.includes("ّ")) return;
      const name = markedKey(text);
      if (!name.includes("ّ")) return;
      recordName(owners, name, owner);
    }
    for (const [text, group] of vocalized) reserve(text, group);
    for (const group of groups.values()) {
      reserve(group.lemma, group);
      if (!group.heading) continue;
      const { headword, word } = group.heading;
      reserve(headword, group);
      recordName(citations, clean(headword), group);
      for (const key of [foldHamzah(word), foldHamzah(dictionaryKey(word))]) {
        const list = verbs.get(key) ?? [];
        list.push(group);
        verbs.set(key, list);
      }
    }
    for (const group of groups.values()) {
      const spelling = dictionaryKey(group.lemma);
      const expanded = dictionaryKey(group.lemma.replaceAll("ٰ", "ا"));
      const rank = (w: string) => (w === spelling ? 0 : w === expanded ? 1 : 2);
      const ordered = [...group.forms.values()].sort(
        (a, b) =>
          rank(a.word) - rank(b.word) ||
          b.count - a.count ||
          a.word.length - b.word.length ||
          a.word.localeCompare(b.word, "ar"),
      );
      group.primary = ordered[0].word;
      group.forms = new Map(ordered.map((f) => [f.word, f]));
      const name = group.heading?.word;
      if (name && owners.get(name) === group) {
        marked.set(name, group);
        const folded = foldHamzah(name);
        if (!owners.has(folded)) recordName(marked, folded, group);
        // Keep primary as the real import key for definitions and edits.
        if (group.primary !== dictionaryKey(name)) group.path = dictionaryPath(name);
      }
      for (const name of new Set([spelling, expanded]))
        if (name && !byWord.has(name)) recordName(names, name, group);
    }
    for (const [word, choices] of byWord) {
      choices.sort(
        (a, b) =>
          a.pos.localeCompare(b.pos) || a.lemma.localeCompare(b.lemma, "ar"),
      );
      const used = new Map<string, number>();
      for (const group of choices) {
        const part = group.part.toLowerCase().replaceAll(" ", "-");
        const n = (used.get(part) ?? 0) + 1;
        used.set(part, n);
        if (group.primary !== word) continue;
        group.slug = choices.length > 1 ? part + (n > 1 ? "-" + n : "") : "";
        group.path ||=
          dictionaryPath(word) + (group.slug ? "/" + group.slug : "");
      }
    }
    // Alternate dictionary spellings and Maʿānī components of fused
    // vocatives. Share the existing sense without counting another token.
    for (const [alias, target] of Object.entries({
      لمحي: "لمحيي",
      يحي: "يحيي",
      وألو: "وأن لو",
      يبنؤم: "ياابنأم",
      ياويلتا: "ياويلتى",
      أسفى: "ياأسفى",
      ويلتنا: "ياويلتنا",
      ويلنا: "ياويلنا",
    })) {
      const list = byWord.get(target);
      if (byWord.has(alias) || list?.length !== 1) continue;
      byWord.set(alias, list);
      (list[0].sources ??= []).push(alias);
    }
    pages = nominalPages(groups.values(), byWord, new Set(reserved));
    for (const group of groups.values()) if (group.heading) headingGroups.push(group);
  }
  function readings(query: string) {
    return pages.get(query.trim().normalize("NFC")) ?? pages.get(dictionaryKey(query));
  }
  function choose(word: string, query: string, slug?: string) {
    const page = readings(query);
    if (page && page[0].primary === word)
      return slug ? page.find(g => g.path.endsWith("/" + slug)) : page[0];
    const choices = byWord.get(word);
    if (!choices) return;
    if (slug) return choices.find((g) => g.slug === slug && g.primary === word);
    if (dictionaryHeadword(dictionaryKey(query)) !== dictionaryKey(query))
      return choices.find((g) => g.pos === "V") || choices[0];
    const match = vocalized.get(clean(query)) ?? markedFamily(query) ?? unmarkedVerb(query);
    return match && choices.includes(match) ? match : choices[0];
  }
  function linkExisting(t: Token) {
    if (t.id == null || !t.simple || !t.lemma || !t.pos) return;
    const lemma = t.lemma.normalize("NFC");
    const group = byWord.get(t.simple)?.find(
      (g) => g.lemma === lemma && g.pos === t.pos,
    );
    if (group) byId.set(t.id, group);
  }
  function verbMatches(query: string) {
    return verbs.get(foldHamzah(markedKey(query)));
  }
  // A direct link may omit the shadda, e.g. تدبر. Only fill a gap when
  // there is exactly one verb and no corpus spelling or lemma owns the key.
  function unmarkedVerb(query: string) {
    if (query.includes("ّ")) return;
    const term = dictionaryKey(query);
    if (byWord.has(term) || names.has(term)) return;
    const matches = verbs.get(foldHamzah(term));
    return matches?.length === 1 ? matches[0] : undefined;
  }
  return { add, finish, readings, byWord, byId, names, markedFamily, unmarkedVerb, verbMatches, headingGroups, choose, linkExisting };
}

// Remove duplicate passages only within the same section. Two quotations
// with different attributions or references must remain distinct.
export function distinctForms(forms: WordDetail[]) {
  const seen = new Set<string>();
  function unique<T>(field: string, values: T[]) {
    return values.filter((value) => {
      if (!value) return false;
      const key =
        field +
        ":" +
        JSON.stringify(value).normalize("NFC").replace(/\s+/g, " ");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return forms.map((form) => {
    const sections = dictionaryCommentary(form);
    return {
      word: form.word,
      headword: form.headword,
      gloss: form.gloss,
      meaning: unique("meaning", form.arabic ? [form.arabic] : []),
      morphology: unique(
        "morphology",
        form.morphology ? [form.morphology] : [],
      ),
      linguistic: unique("linguistic", sections.linguistic),
      quranic: unique("quranic", sections.quranic),
      commentary: unique("commentary", sections.commentary),
      scholars: unique("scholars", sections.scholars),
      benefit: unique("benefit", sections.benefits),
      context: unique("context", sections.contexts),
    };
  });
}
