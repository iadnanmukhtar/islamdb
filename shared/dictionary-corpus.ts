export const quranCorpus = {
  name: "Quranic Arabic Corpus",
  url: "https://corpus.quran.com/",
};

export type CorpusAnalysis = {
  pos: string;
  lemma: string | null;
  stem: string;
  root: string | null;
  grammar: string;
  segments: string;
  ref: string;
  label: string;
  count: number;
};

// https://corpus.quran.com/documentation/tagset.jsp
const parts: Record<string, string> = {
  N: "Noun",
  PN: "Proper noun",
  ADJ: "Adjective",
  IMPN: "Imperative verbal noun",
  PRON: "Personal pronoun",
  DEM: "Demonstrative pronoun",
  REL: "Relative pronoun",
  T: "Time adverb",
  LOC: "Location adverb",
  V: "Verb",
  P: "Preposition",
  CONJ: "Coordinating conjunction",
  SUB: "Subordinating conjunction",
  ACC: "Accusative particle",
  AMD: "Amendment particle",
  ANS: "Answer particle",
  AVR: "Aversion particle",
  CERT: "Particle of certainty",
  COND: "Conditional particle",
  EXH: "Exhortation particle",
  EXL: "Explanation particle",
  EXP: "Exceptive particle",
  FUT: "Future particle",
  INC: "Inceptive particle",
  INT: "Interpretation particle",
  INTG: "Interrogative particle",
  NEG: "Negative particle",
  PRO: "Prohibition particle",
  RES: "Restriction particle",
  RET: "Retraction particle",
  SUP: "Supplemental particle",
  SUR: "Surprise particle",
  INL: "Quranic initials",
};

const features: Record<string, string> = {
  PERF: "Perfect",
  IMPF: "Imperfect",
  IMPV: "Imperative",
  PASS: "Passive",
  ACT: "Active",
  PCPL: "Participle",
  VN: "Verbal noun",
  INDEF: "Indefinite",
  ACC: "Accusative",
  GEN: "Genitive",
  NOM: "Nominative",
  "MOOD:JUS": "Jussive",
  "MOOD:SUBJ": "Subjunctive",
  "MP:SND": "Sound masculine plural",
  "FP:SND": "Sound feminine plural",
  SP: "Special group",
  M: "Masculine",
  F: "Feminine",
};
const persons: Record<string, string> = {
  1: "1st person",
  2: "2nd person",
  3: "3rd person",
};
const numbers: Record<string, string> = {
  S: "singular",
  D: "dual",
  P: "plural",
};

function feature(code: string) {
  if (features[code]) return features[code];
  if (/^\([IVX]+\)$/.test(code)) return "Form " + code.slice(1, -1);
  const person = /^([123]?)([MF]?)([SDP])$/.exec(code);
  if (!person) return code;
  const [, p, g, n] = person;
  const gender = features[g];
  return [persons[p], p ? gender?.toLowerCase() : gender, numbers[n]]
    .filter(Boolean)
    .join(" ");
}

export function describeGrammar(pos: string, grammar: string) {
  const tags = grammar.trim().split(/\s+/);
  const start = tags.indexOf(pos);
  if (start >= 0) tags.splice(0, start + 1);
  return { part: parts[pos] ?? pos, features: tags.map(feature).join(" · ") };
}

// Compare display spellings only. Optional length marks on alif maqṣūrah
// and the recitation shaddah on a prefixed wāw do not change the analysis.
// Keep vowels, hamzah, stem shaddah and grammatical case distinct.
function comparisonForm(value: string) {
  return value.normalize("NFC")
    .replace(/ى\u0670?\u0653?/gu, "ى")
    .replace(/^وَ\u0651\+/u, "وَ+");
}

type CorpusRow = ReturnType<typeof describeGrammar> &
  Pick<CorpusAnalysis, "lemma" | "stem" | "root"> & {
    attached: Map<string, string>;
  };

export function corpusRows(analyses: CorpusAnalysis[]) {
  const rows = new Map<string, CorpusRow>();
  for (const { pos, grammar, lemma, stem, root, segments } of analyses) {
    const { part, features } = describeGrammar(pos, grammar);
    const key = JSON.stringify([part, features, lemma, comparisonForm(stem), root]);
    let row = rows.get(key);
    if (!row) {
      row = { part, features, lemma, stem, root, attached: new Map() };
      rows.set(key, row);
    }
    // Prefer an attested spelling matching the lemma, regardless of verse order.
    if (stem === lemma) row.stem = stem;
    if (segments.includes("+")) {
      const form = comparisonForm(segments);
      if (!row.attached.has(form) || stem === lemma)
        row.attached.set(form, segments);
    }
  }
  return [...rows.values()];
}
