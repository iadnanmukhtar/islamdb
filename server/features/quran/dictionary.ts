import { glossKey } from "./studyKeys.js";
import { readFile, stat } from "node:fs/promises";
import { root } from "../../../scripts/config.js";
import {
  dictionaryKey as key,
  dictionaryAlphabet,
  dictionaryLookupKey,
  foldHamzah,
  ilYasin,
  ilYasinRef,
  ilYasinHeadword,
  ilYasinFragments,
  dictionaryInitial,
  dictionaryEditId,
  dictionaryPath,
  dictionaryRevision,
  corpusAliases,
  corpusKey,
} from "../../../shared/dictionary-key.js";
import {
  dictionaryReferences,
  morphologyBody,
  referenceQuery,
} from "./dictionary-references.js";
import { gharibKey } from "../../../shared/gharib.js";
import { gharibLemma, gharibVerse } from "./gharib.js";
import type { MaaniMeaning } from "../../../shared/dictionary-commentary.js";
import { rows } from "../../db.js";
import { applyDictionaryEdits, dictionaryEdits } from "./dictionary-edits.js";
import {
  createFamilies,
  distinctForms,
  type Family,
  type Token,
} from "./dictionary-lemmas.js";
import type { CorpusAnalysis } from "../../../shared/dictionary-corpus.js";
// Production must never pick up a partial import checkpoint.
const dir =
  process.env.NODE_ENV === "production" ? undefined : root + "/var/dictionary/";
export type Entry = {
  word: string;
  headword: string;
  root: string;
  gloss: string;
  refs: string[];
  glosses?: string[];
  occurrences?: { ref: string; meaning_en: string }[];
  maani?: MaaniMeaning[];
};
// Maʿānī indexes these components separately. The corpus translates the
// whole vocative (e.g. يا ويلنا = "O woe to us!"), not its two parts.
const vocativeGlosses = new Map([
  ["يا", "O (vocative)"],
  ["أسفى", "my grief"],
  ["ويلتنا", "woe to us"],
  ["ويلنا", "woe to us"],
]);

async function optional(file: string) {
  if (!dir) return;
  try {
    return JSON.parse(await readFile(dir + file + ".json", "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
}
async function build() {
  const words = new Map<string, Entry>();
  const source = (await rows(
    `SELECT w.id,w.surah,w.ayah,w.word,w.text,w.meaning_en,w.root,w.lemma,w.pos,w.stem,
        w.grammar_stem,w.parts_of_speech,d.dictionary_word AS simple,
        CASE WHEN w.grammar_prefix1='VOC' THEN w.prefix1
             WHEN w.grammar_prefix2='VOC' THEN w.prefix2 END AS vocative
      FROM quran_corpus_words w LEFT JOIN quran_dictionary_corpus d ON d.corpus_word_id=w.id
     WHERE w.ayah>0 OR (w.surah=1 AND w.ayah=0) ORDER BY w.surah,w.ayah,w.word`,
  )) as unknown as Token[];
  const tokens: Token[] = [];
  const opening: Token[] = [];
  for (const token of source) {
    if (token.ayah === 0) opening.push(token);
    else tokens.push(token);
  }
  const families = createFamilies();
  const aliases = corpusAliases(tokens);
  const verseWords = new Map<string, (Family | undefined)[]>();
  const vocatives = new Map<string, { index: number; word: number }[]>();
  for (const t of tokens) {
    const word = corpusKey(t, aliases);
    if (!word) continue;
    let item = words.get(word);
    if (!item) {
      item = {
        word,
        headword: t.text,
        root: (t.root || "").replaceAll(" ", ""),
        gloss: t.meaning_en || "",
        refs: [],
      };
      words.set(word, item);
    }
    const ref = t.surah + ":" + t.ayah;
    item.refs.push(ref);
    const positionKeys = verseWords.get(ref) || [];
    // يا and ها both have the VOC tag. Keep the prefix lookup separate
    // from the attached word's own lemma, position and occurrence count.
    if (t.vocative?.startsWith("ي")) {
      const matches = vocatives.get(ref) ?? [];
      matches.push({ index: positionKeys.length, word: t.word });
      vocatives.set(ref, matches);
    }
    const family = families.add(word, t);
    const parts = word === ilYasin ? [t.text] : t.text.trim().split(/\s+/);
    for (const part of parts)
      positionKeys.push(
        parts.length > 1 && key(part) === "ما" ? undefined : family,
      );
    verseWords.set(ref, positionKeys);
    (item.occurrences ??= []).push({
      ref: ref + ":" + t.word,
      meaning_en: t.meaning_en,
    });
    const glosses = (item.glosses ??= []);
    if (t.meaning_en && !glosses.includes(t.meaning_en))
      glosses.push(t.meaning_en);
  }
  const references = dictionaryReferences(
    (await rows(referenceQuery)).map((r) => ({
      num: Number(r.num),
      title: r.title,
      title_en: r.title_en,
      ayahs: Number(r.ayahs),
    })),
  );
  const meanings = await rows(
    "SELECT surah,ayah,phrase,meaning,lookup_words FROM quran_dictionary_maani ORDER BY surah,ayah,ordinal",
  ).catch((error) => {
    if (error.code === "ER_NO_SUCH_TABLE") return [];
    throw error;
  });
  for (const { surah, ayah, phrase, meaning, lookup_words } of meanings) {
    const citation = references.label(surah + ":" + ayah);
    const targets =
      surah + ":" + ayah === ilYasinRef
        ? [ilYasin]
        : (lookup_words as string[]);
    for (const word of targets) {
      const entry: Entry = words.get(word) || {
        word,
        headword: word,
        root: "",
        gloss: vocativeGlosses.get(word) ?? "",
        refs: [],
      };
      const items = (entry.maani ??= []);
      let item = items.find(
        (m) => m.phrase === phrase && m.meaning === meaning,
      );
      if (!item) {
        item = { phrase, meaning, references: [] };
        items.push(item);
      }
      if (citation && !item.references.includes(citation))
        item.references.push(citation);
      words.set(word, entry);
    }
  }
  families.finish([...words.keys(), ...aliases.plain.keys()]);
  // The istiʿādhah is a lookup source only. It must never add an āyah,
  // occurrence, gloss or grammatical example to a numbered Quran entry.
  for (const token of opening) families.linkExisting(token);
  return { words, resolve: aliases.resolve, verseWords, references, families, vocatives };
}
let corpus: ReturnType<typeof build> | undefined;
export async function dictionaryVersion() {
  if (!dir) return dictionaryRevision;
  try {
    return (await stat(dir + "index.json")).mtimeMs;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return dictionaryRevision;
  }
}

// The importer publishes file checkpoints locally. A clean release has no
// var/ directory and uses the same database as the corpus and Maʿānī.
async function loadPublishedIndex() {
  return rows(`SELECT word, detail->>'$.headword' AS headword,
    detail->>'$.gloss' AS gloss, detail->>'$.root' AS root
    FROM quran_dictionary_entries ORDER BY word`).catch((error) => {
    if (error.code === "ER_NO_SUCH_TABLE") return [];
    throw error;
  });
}
let publishedIndex: ReturnType<typeof loadPublishedIndex> | undefined;
function dictionaryIndex(stamp: number | string) {
  if (stamp !== dictionaryRevision) return optional("index");
  // Concurrent cold lookups share one metadata query.
  return (publishedIndex ??= loadPublishedIndex().catch((error) => {
    publishedIndex = undefined;
    throw error;
  }));
}
let version: number | string | undefined;
let imported = new Set<string>();
let catalog = new Map<string, Entry>();
let foldedWords = new Map<string, Entry[]>();
let browseIndex: ReturnType<typeof createDictionaryIndex> | undefined;
type Edits = Awaited<ReturnType<typeof dictionaryEdits>>;
let indexedEdits: Edits | undefined;
function getCorpus() {
  return (corpus ??= build().catch((e) => {
    corpus = undefined;
    throw e;
  }));
}

// Identical vocalizations can have different grammatical roles. Use the
// actual corpus position when opening a word from a verse.
export async function dictionaryLinks(items: Record<string, any>[]) {
  const { families } = await getCorpus();
  for (const item of items) {
    if (item.dictionary_word)
      item.dictionary_url =
        families.byId.get(item.corpus_word_id ?? item.id)?.path ??
        dictionaryPath(item.dictionary_word);
  }
}

export async function gharibStudy(ref: string) {
  const { families } = await getCorpus();
  const [surah, ayah] = ref.split(":");
  const words = await rows("SELECT id,word FROM quran_corpus_words WHERE surah=? AND ayah=?", [surah, ayah]);
  const paths = new Map(words.map(w => [w.word, families.byId.get(w.id)]));
  return (await gharibVerse(ref)).map(entry => {
    const family = entry.word && paths.get(entry.word);
    return {...entry, entryId:glossKey(entry), ...(family && family.lemma === entry.lemma?.normalize("NFC") && {path:family.path})};
  });
}

async function entries() {
  const {
    words: base,
    vocatives,
    families,
    resolve,
    verseWords,
    references,
  } = await getCorpus();
  const stamp = await dictionaryVersion();
  if (stamp !== version) {
    const next = new Map(base);
    const keys = new Set<string>();
    const index = await dictionaryIndex(stamp);
    for (const item of index) {
      if (ilYasinFragments.includes(item.word)) continue;
      keys.add(item.word);
      const prev = base.get(item.word);
      next.set(item.word, {
        ...prev,
        ...item,
        headword: item.word === ilYasin ? ilYasinHeadword : item.headword,
        refs: prev?.refs || [],
        gloss: item.gloss || prev?.gloss || "",
        root: prev?.root || item.root || "",
      });
    }
    const folded = new Map<string, Entry[]>();
    for (const entry of next.values()) {
      const spelling = foldHamzah(entry.word);
      const variants = folded.get(spelling) ?? [];
      variants.push(entry);
      folded.set(spelling, variants);
    }
    foldedWords = folded;
    imported = keys;
    catalog = next;
    browseIndex = undefined;
    version = stamp;
  }
  const words = catalog,
    folded = foldedWords;
  const edits = await dictionaryEdits();
  const headingChoice = (group: Family) =>
    choiceFor(words.get(group.primary)!, families.byWord.get(group.primary)!, edits, group, true);
  // Both dictionary and global results should put the marked sense first
  // without disturbing the tab order or the alphabetical index.
  const choicesFor = (query: string) => {
    const input = query.slice(0, 100);
    const page = families.readings(input);
    const preferred = families.markedFamily(input) ?? families.unmarkedVerb(input);
    return (item: Entry) => {
      if (page && page[0].primary === item.word) return page.map(headingChoice);
      const list = choices(item, families, edits, true);
      if (preferred && list.length > 1 && preferred.primary === item.word)
        list.sort((a, b) => Number(b.path === preferred.path) - Number(a.path === preferred.path));
      return list;
    };
  };
  return {
    edits,
    catalog,
    imported,
    families,
    folded,
    resolve: (query: string) => {
      const input = query.slice(0, 100);
      const marked = families.markedFamily(input);
      if (marked) return words.get(marked.primary);
      const term = dictionaryLookupKey(input);
      const page = families.readings(input);
      if (page) return words.get(page[0].primary);
      const variants = folded.get(foldHamzah(term));
      // Never choose a homograph by database order when hamzah was omitted.
      const entry = resolve(words, input, variants);
      if (entry || variants) return entry;
      const alias = families.names.get(term) ?? families.unmarkedVerb(input);
      return alias && words.get(alias.primary);
    },
    choices: (item: Entry) => choices(item, families, edits, false),
    choicesFor,
    headingChoice,
    vocatives,
    verseWords,
    references,
  };
}
export async function dictionaryCatalog() {
  const { catalog, imported, resolve, choices, choicesFor, families, headingChoice, edits } = await entries();
  return {
    edits,
    catalog,
    imported,
    resolve,
    choices,
    choicesFor,
    gharibGroups: () => new Set(families.byId.values()),
    citationHeadings: () => families.headingGroups.map(headingChoice),
    batchSize: version === dictionaryRevision ? 500 : 48,
  };
}

type IndexWord = Pick<Entry, "word" | "headword" | "gloss"> & {
  path?: string;
  part?: string;
};
function partLabel(group: Family, list: Family[]) {
  return list.some((other) => other !== group && other.pos === group.pos)
    ? group.part + " · " + group.lemma
    : group.part;
}
function choiceFor(entry: Entry, list: Family[], edits: Edits, group: Family | undefined, searching: boolean) {
  const { word, headword, gloss, root } = entry;
  const form = list.length > 1 ? group?.forms.get(word) : undefined;
  const path = group?.path ?? dictionaryPath(word);
  // Alphabetical browsing still lists the attested form under its own letter.
  const primary = !group || (group.primary === word && (searching || !group.heading));
  const changes = primary ? edits.get(path) : undefined;
  const heading = primary ? group?.heading : undefined;
  return {
    word,
    root: group?.root ?? root,
    headword: changes?.get("headword") ?? heading?.headword ?? form?.headword ?? headword,
    gloss: changes?.get("gloss_en") ?? heading?.gloss ?? form?.gloss ?? gloss,
    part: group ? partLabel(group, list) : "",
    path,
  };
}
function choices(entry: Entry, families: ReturnType<typeof createFamilies>, edits: Edits, searching: boolean) {
  const list = families.byWord.get(entry.word) ?? [];
  return (list.length ? list : [undefined]).map(group => choiceFor(entry, list, edits, group, searching));
}

// Offsets are relative to the chosen letter. Each initial appears once,
// even if a page starts midway through a group or crosses a boundary.
export function createDictionaryIndex(source: Iterable<IndexWord>) {
  const groups = new Map<string, IndexWord[]>();
  for (const { word, headword, gloss, path, part } of source) {
    const initial = dictionaryInitial(word);
    const group = groups.get(initial) ?? [];
    group.push({ word, headword, gloss, ...(path ? { path, part } : {}) });
    groups.set(initial, group);
  }
  const { compare } = new Intl.Collator("ar");
  const starts = new Map<string, number>();
  const words: (IndexWord & { initial?: string })[] = [];
  for (const letter of dictionaryAlphabet) {
    starts.set(letter, words.length);
    const group = groups.get(letter) ?? [];
    group.sort((a, b) => compare(a.word, b.word));
    if (group.length) {
      words.push({ ...group[0], initial: letter }, ...group.slice(1));
    }
  }
  return (letter: string, offset: number) => {
    const start = (starts.get(letter) ?? words.length) + offset;
    const items = words.slice(start, start + 60);
    return {
      items,
      nextOffset:
        start + items.length < words.length ? offset + items.length : null,
    };
  };
}

export async function browseDictionary(letter: string, offset: number) {
  const { catalog, choices, edits } = await entries();
  if (!browseIndex || indexedEdits !== edits) {
    browseIndex = createDictionaryIndex([...catalog.values()].flatMap(choices));
    indexedEdits = edits;
  }
  return browseIndex(letter, offset);
}

export type WordDetail = Entry & {
  gharib?: Awaited<ReturnType<typeof gharibLemma>>;
  counts?: { forms: number; occurrences: number; surahs: number; ayahs: number };
  corpus?: CorpusAnalysis[];
  path?: string;
  tabs?: { part: string; path: string }[];
  forms?: ReturnType<typeof distinctForms>;
  part?: string;
  arabic?: string;
  morphology?: string;
  contexts?: string[];
  commentary?: string[];
  scholars?: { text: string; attribution?: string }[];
  statistics?: string[];
};

function withDetail(
  entry: Entry,
  detail?: Partial<WordDetail> & { url?: string },
): WordDetail {
  const { url: _sourceUrl, ...source } = detail ?? {};
  if (source.morphology) source.morphology = morphologyBody(source.morphology);
  return {
    ...entry,
    ...source,
    root: entry.root || source.root || "",
    gloss: source.gloss || entry.gloss,
  };
}

// Both fragment imports refer exclusively to 37:130. Keep their distinct
// notes, but never use a fragment's headword or morphology for the full name.
function joinedName(entry: WordDetail, fragments: (WordDetail | undefined)[]) {
  const sources = [entry, ...fragments.filter((v): v is WordDetail => !!v)];
  const scholars = sources.flatMap((s) => s.scholars ?? []);
  return {
    ...entry,
    headword: ilYasinHeadword,
    morphology: undefined,
    arabic: [...new Set(sources.map((s) => s.arabic).filter(Boolean))].join(
      "\n",
    ),
    contexts: [...new Set(sources.flatMap((s) => s.contexts ?? []))],
    commentary: [...new Set(sources.flatMap((s) => s.commentary ?? []))],
    scholars: [
      ...new Map(scholars.map((q) => [JSON.stringify(q), q])).values(),
    ],
  };
}

async function readDetails(
  words: string[],
): Promise<Map<string, WordDetail | undefined>> {
  if (version !== dictionaryRevision || (!imported.size && dir)) {
    const records = await Promise.all(
      words.map(
        async (word) =>
          [
            word,
            /^[\p{Script=Arabic} ]+$/u.test(word)
              ? await optional("word-" + word)
              : undefined,
          ] as const,
      ),
    );
    return new Map(records);
  }
  const published = words.filter(
    (word) => imported.has(word) || ilYasinFragments.includes(word),
  );
  if (!published.length) return new Map();
  const records = await rows(
    `SELECT word,detail FROM quran_dictionary_entries WHERE word IN (${published.map(() => "?").join(",")})`,
    published,
  );
  return new Map(records.map((row) => [row.word, row.detail]));
}

// Search reads the whole dictionary. Fetch a batch per query instead of
// issuing one round trip per word. Keep corpus-only forms in their positions.
export async function dictionaryDetails(items: Entry[]): Promise<WordDetail[]> {
  const words = items.map((item) => item.word);
  if (words.includes(ilYasin)) words.push(...ilYasinFragments);
  const details = await readDetails(words);
  return items.map((entry) => {
    const detail = withDetail(entry, details.get(entry.word));
    return entry.word === ilYasin
      ? joinedName(
          detail,
          ilYasinFragments.map((w) => details.get(w)),
        )
      : detail;
  });
}

type Snapshot = Awaited<ReturnType<typeof entries>>;

function dictionaryStatistics(
  refs: string[], occurrences: number, forms: number, references: Snapshot["references"],
) {
  const surahs = new Set(refs.map(ref => ref.split(":")[0])).size;
  const counts = { forms, occurrences, surahs, ayahs: new Set(refs).size };
  if (!refs.length) return { counts, statistics: [] };
  const first = refs[0];
  const last = refs[refs.length - 1];
  return {
    counts,
    statistics: [
      "مرات الورود " + occurrences,
      "عدد السور " + surahs,
      "أول ورود " + (references.label(first) ?? first),
      "آخر ورود " + (references.label(last) ?? last),
    ],
  };
}

async function dictionaryDetail(
  snapshot: Snapshot,
  entry: Entry,
  query: string,
  sense?: string,
): Promise<WordDetail | undefined> {
  const { families, catalog, references } = snapshot;
  const group = families.choose(entry.word, query, sense);
  if (!group) {
    if (sense) return;
    const [detail] = await dictionaryDetails([entry]);
    if (entry.word === "يا") {
      detail.refs = [...snapshot.vocatives.keys()];
      detail.occurrences = [...snapshot.vocatives].flatMap(([ref, matches]) =>
        matches.map(({ word }) => ({ ref: ref + ":" + word, meaning_en: entry.gloss })),
      );
      Object.assign(detail, dictionaryStatistics(detail.refs, detail.occurrences.length, 1, references));
    }
    return applyDictionaryEdits(detail, snapshot.edits);
  }
  const members = [...group.forms.keys()].map((word) => catalog.get(word)!);
  for (const alias of group.sources ?? []) {
    const source = catalog.get(alias);
    if (source) members.push(source);
  }
  const forms = await dictionaryDetails(members);
  const citations = new Set(group.refs.map(references.label));
  const gharib = await gharibLemma(group.lemma);
  for (const form of forms) {
    if ((families.byWord.get(form.word)?.length ?? 0) < 2) continue;
    const variant = group.forms.get(form.word)!;
    if (form.maani)
      form.maani = form.maani
        .map((item) => ({
          ...item,
          references: item.references.filter((ref) => citations.has(ref)),
        }))
        .filter((item) => item.references.length);
    form.headword = variant.headword;
    form.gloss = variant.gloss;
    // The imported page may describe a different reading of this spelling.
    const morph = key(form.morphology || "");
    if (
      (group.pos !== "V" && /: فعل /.test(morph)) ||
      (group.pos === "V" && /: اسم[ ،]/.test(morph))
    )
      delete form.morphology;
  }
  const parts = (group.heading && families.readings(group.heading.word)) ?? families.byWord.get(group.primary)!;
  const tabs = parts.map((g) => ({ part: partLabel(g, parts), path: g.path }));
  const refs = group.refs;
  const corpus = [...group.analyses.values()].map((item) => ({
    ...item,
    label: references.label(item.ref) ?? item.ref,
  }));
  const detail = applyDictionaryEdits({
    ...forms[0],
    ...group.heading,
    root: group.root,
    gharib,
    path: group.path,
    tabs,
    part: group.part,
    forms: distinctForms(forms),
    corpus,
    refs,
    occurrences: group.occurrences,
    glosses: [
      ...new Set(group.occurrences.map((o) => o.meaning_en).filter(Boolean)),
    ],
    // Supplementary spellings supply definitions, not additional Quran forms.
    ...dictionaryStatistics(refs, group.occurrences.length, group.forms.size, references),
  }, snapshot.edits);
  // Hide redundant Ma'ani citations only after applying edits. Keep original
  // field ordinals so a neighboring inline edit cannot change its target.
  const overlaps = gharib.filter(e => e.overlap);
  if (overlaps.length) for (const form of detail.forms ?? []) {
    form.context = form.context.flatMap((item, ordinal) => {
      if (!item.phrase || !item.attribution) return [{...item, ordinal}];
      const duplicates = new Set(overlaps.filter(e =>
        gharibKey(e.text) === gharibKey(item.phrase!) && gharibKey(e.meaning) === gharibKey(item.text)
      ).map(e => references.label(e.ref)));
      const attribution = item.attribution.split("، ").filter(label => !duplicates.has(label)).join("، ");
      return attribution ? [{...item, ordinal, attribution}] : [];
    });
  }
  return detail;
}

export async function dictionarySamples(
  word: string,
  offset: number,
  sense?: string,
) {
  const { resolve, verseWords, references, families, vocatives } = await entries();
  const entry = resolve(word);
  const group = entry && families.choose(entry.word, word, sense);
  const prefix = !group && !sense && entry?.word === "يا";
  const refs = prefix ? [...vocatives.keys()] : [...new Set(group?.refs ?? [])];
  const page = refs.slice(offset, offset + 5);
  const positions = new Map(page.map((ref) => {
    const matches = prefix && vocatives.get(ref);
    const highlights = verseWords.get(ref)?.map((key, i) =>
      matches ? matches.some((m) => m.index === i) : key === group,
    );
    return [ref, highlights];
  }));
  return {
    page,
    positions,
    referenceLabel: references.label,
    chapter: references.chapter,
    nextOffset:
      offset + page.length < refs.length ? offset + page.length : null,
  };
}

export async function lookupDictionaryWord(query: string, sense?: string) {
  const snapshot = await entries();
  const entry = snapshot.resolve(query);
  const item = entry && await dictionaryDetail(snapshot, entry, query, sense);
  if (item) return { item, referenceLabel: snapshot.references.label };
}

type Candidate = Entry & { choice?: ReturnType<typeof choices>[number] };
function* glossCandidates(snapshot: Snapshot, options: Snapshot["choices"]): Iterable<Candidate> {
  // Split corrected spellings and entries with citation glosses into senses.
  // The original corpus glosses remain searchable.
  const changed = new Set(snapshot.families.headingGroups.map(g => g.primary));
  for (const [path, fields] of snapshot.edits) {
    if (!fields.has("gloss_en")) continue;
    const item = snapshot.resolve(dictionaryEditId(path).split(":")[0]);
    if (item) changed.add(item.word);
  }
  for (const entry of snapshot.catalog.values()) {
    if (!changed.has(entry.word)) yield entry;
    else for (const choice of options(entry))
      yield { ...entry, gloss: choice.gloss, choice };
  }
}

export async function dictionary(
  query: string,
  detail: boolean,
  contains = false,
  offset = 0,
  sense?: string,
) {
  const term = key(query.slice(0, 100));
  if (!term) return { items: [] };
  const snapshot = await entries();
  const words = snapshot.catalog;
  const exact = snapshot.resolve(query);
  if (detail) {
    if (!exact) return { items: [] };
    const row = await dictionaryDetail(snapshot, exact, query, sense);
    return { items: row ? [row] : [] };
  }
  // The vocalized corpus spelling can identify مالك even when stripping
  // its marks produces ملك. Match variants of the resolved form first.
  const variants = snapshot.folded.get(foldHamzah(exact?.word ?? term)) ?? [];
  const direct = exact
    ? [exact, ...variants.filter((item) => item !== exact)]
    : variants;
  const options = snapshot.choicesFor(query);
  const candidates = /[a-z]/.test(term)
    ? glossCandidates(snapshot, options)
    : words.values();
  const matches: Candidate[] = contains
    ? rankDictionary(candidates, term, exact, true)
    : direct.length
      ? direct
      : rankDictionary(candidates, term, exact, false).slice(0, 1);
  const start = contains ? offset : 0;
  let results = matches.flatMap(item => item.choice ?? options(item));
  // A citation can share a spelling with another sense (e.g. بَيَّنَ and
  // بَيِّن). Offer both, keeping the exact reading and its URL first.
  const verbs = snapshot.families.verbMatches(query.slice(0, 100));
  if (verbs) {
    const first = exact ? direct.flatMap(options) : [];
    const promoted = new Map([...first, ...verbs.map(snapshot.headingChoice)].map(item => [item.path, item]));
    results = [...promoted.values(), ...results.filter(item => !promoted.has(item.path))];
  }
  return {
    total: results.length,
    items: contains ? results.slice(start, start + 40) : results,
  };
}

export function rankDictionary<
  T extends Pick<Entry, "word" | "gloss" | "root" | "glosses">,
>(entries: Iterable<T>, term: string, exact: T | undefined, contains: boolean) {
  const direct: T[] = exact ? [exact] : [],
    prefix: T[] = [],
    inside: T[] = [],
    roots: T[] = [];
  term = foldHamzah(term);
  const english = /[a-z]/.test(term);
  for (const item of entries) {
    if (item === exact) continue;
    const word = english ? item.word : foldHamzah(item.word);
    const gloss = english ? item.gloss.toLowerCase() : "";
    const variants = english ? item.glosses : undefined;
    if (
      word === term ||
      gloss === term ||
      variants?.some((g) => g.toLowerCase() === term)
    )
      direct.push(item);
    else if (
      word.startsWith(term) ||
      gloss.startsWith(term) ||
      variants?.some((g) => g.toLowerCase().startsWith(term))
    )
      prefix.push(item);
    else if (
      contains &&
      (word.includes(term) ||
        gloss.includes(term) ||
        variants?.some((g) => g.toLowerCase().includes(term)))
    )
      inside.push(item);
    else if (foldHamzah(item.root) === term) roots.push(item);
  }
  return direct.concat(prefix, inside, roots);
}
