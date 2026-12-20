import { readFile, stat } from "node:fs/promises";
import { root } from "../../../scripts/config.js";
import {
  dictionaryKey as key,
  dictionaryAlphabet,
  dictionaryInitial,
  dictionaryPath,
  dictionaryRevision,
  corpusAliases,
  corpusKey,
} from "../../../shared/dictionary-key.js";
import {
  dictionaryReferences,
  referenceQuery,
} from "./dictionary-references.js";
import type { MaaniMeaning } from "../../../shared/dictionary-commentary.js";
import { rows } from "../../db.js";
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
  const tokens = (await rows(
    `SELECT w.id,w.surah,w.ayah,w.word,w.text,w.meaning_en,w.root,w.lemma,w.pos,w.stem,
        w.grammar_stem,w.parts_of_speech,d.dictionary_word AS simple
      FROM quran_corpus_words w LEFT JOIN quran_dictionary_corpus d ON d.corpus_word_id=w.id
     WHERE w.ayah>0 ORDER BY w.surah,w.ayah,w.word`,
  )) as unknown as Token[];
  const families = createFamilies();
  const aliases = corpusAliases(tokens);
  const verseWords = new Map<string, (Family | undefined)[]>();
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
    const family = families.add(word, t);
    const parts = t.text.trim().split(/\s+/);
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
    for (const word of lookup_words as string[]) {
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
  families.finish();
  return { words, resolve: aliases.resolve, verseWords, references, families };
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
let browseIndex: ReturnType<typeof createDictionaryIndex> | undefined;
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

async function entries() {
  const {
    words: base,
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
      keys.add(item.word);
      const prev = base.get(item.word);
      next.set(item.word, {
        ...prev,
        ...item,
        refs: prev?.refs || [],
        gloss: item.gloss || prev?.gloss || "",
        root: item.root || prev?.root || "",
      });
    }
    imported = keys;
    catalog = next;
    browseIndex = undefined;
    version = stamp;
  }
  const words = catalog;
  return {
    catalog,
    imported,
    families,
    resolve: (query: string) =>
      resolve(words, query) ??
      words.get(families.names.get(key(query))?.primary || ""),
    choices: (item: Entry) => choices(item, families),
    verseWords,
    references,
  };
}
export async function dictionaryCatalog() {
  const { catalog, imported, resolve, choices } = await entries();
  return {
    catalog,
    imported,
    resolve,
    choices,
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
function choices(entry: Entry, families: ReturnType<typeof createFamilies>) {
  const list = families.byWord.get(entry.word);
  const { word, headword, gloss, root } = entry;
  if (!list)
    return [
      { word, headword, gloss, root, path: dictionaryPath(word), part: "" },
    ];
  return list.map((g) => {
    const form = g.forms.get(word)!;
    return {
      word,
      root,
      headword: list.length > 1 ? form.headword : headword,
      gloss: list.length > 1 ? form.gloss : gloss,
      part: partLabel(g, list),
      path: g.path,
    };
  });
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
  const { catalog, choices } = await entries();
  browseIndex ??= createDictionaryIndex([...catalog.values()].flatMap(choices));
  return browseIndex(letter, offset);
}

export type WordDetail = Entry & {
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
  return {
    ...entry,
    ...source,
    root: source.root || entry.root,
    gloss: source.gloss || entry.gloss,
  };
}

// Search reads the whole dictionary. Fetch a batch per query instead of
// issuing one round trip per word. Keep corpus-only forms in their positions.
export async function dictionaryDetails(items: Entry[]): Promise<WordDetail[]> {
  if (version !== dictionaryRevision || (!imported.size && dir)) {
    return Promise.all(
      items.map(async (entry) =>
        withDetail(
          entry,
          /^[\p{Script=Arabic} ]+$/u.test(entry.word)
            ? await optional("word-" + entry.word)
            : undefined,
        ),
      ),
    );
  }
  const words = items
    .map((item) => item.word)
    .filter((word) => imported.has(word));
  if (!words.length) return items.map((item) => ({ ...item }));
  const records = await rows(
    `SELECT word,detail FROM quran_dictionary_entries WHERE word IN (${words.map(() => "?").join(",")})`,
    words,
  );
  const details = new Map(records.map((row) => [row.word, row.detail]));
  return items.map((entry) => withDetail(entry, details.get(entry.word)));
}

type Snapshot = Awaited<ReturnType<typeof entries>>;
async function dictionaryDetail(
  snapshot: Snapshot,
  entry: Entry,
  query: string,
  sense?: string,
): Promise<WordDetail | undefined> {
  const { families, catalog, references } = snapshot;
  const group = families.choose(entry.word, query, sense);
  if (!group) return sense ? undefined : (await dictionaryDetails([entry]))[0];
  const members = [...group.forms.keys()].map((word) => catalog.get(word)!);
  const forms = await dictionaryDetails(members);
  const citations = new Set(group.refs.map(references.label));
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
    form.root =
      group.analyses.values().next().value?.root?.replaceAll(" ", "") || "";
    // The imported page may describe a different reading of this spelling.
    const morph = key(form.morphology || "");
    if (
      (group.pos !== "V" && /: فعل /.test(morph)) ||
      (group.pos === "V" && /: اسم[ ،]/.test(morph))
    )
      delete form.morphology;
  }
  const parts = families.byWord.get(group.primary)!;
  const tabs = parts.map((g) => ({ part: partLabel(g, parts), path: g.path }));
  const refs = group.refs;
  const corpus = [...group.analyses.values()].map((item) => ({
    ...item,
    label: references.label(item.ref) ?? item.ref,
  }));
  return {
    ...forms[0],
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
    statistics: [
      "مرات الورود " + refs.length,
      "عدد السور " + new Set(refs.map((r) => r.split(":")[0])).size,
      "أول ورود " + (references.label(refs[0]) ?? refs[0]),
      "آخر ورود " +
        (references.label(refs[refs.length - 1]) ?? refs[refs.length - 1]),
    ],
  };
}

export async function dictionarySamples(
  word: string,
  offset: number,
  sense?: string,
) {
  const { resolve, verseWords, references, families } = await entries();
  const entry = resolve(word);
  const group = entry && families.choose(entry.word, word, sense);
  const refs = [...new Set(group?.refs ?? [])];
  const page = refs.slice(offset, offset + 5);
  const positions = new Map(
    page.map((ref) => [ref, verseWords.get(ref)?.map((key) => key === group)]),
  );
  return {
    page,
    positions,
    referenceLabel: references.label,
    chapter: references.chapter,
    nextOffset:
      offset + page.length < refs.length ? offset + page.length : null,
  };
}

export async function lookupDictionaryWord(query: string) {
  const snapshot = await entries();
  const entry = snapshot.resolve(query);
  if (entry)
    return {
      item: (await dictionaryDetail(snapshot, entry, query))!,
      referenceLabel: snapshot.references.label,
    };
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
  const matches = rankDictionary(words.values(), term, exact, contains);
  const start = contains ? offset : 0;
  const results = (contains ? matches : matches.slice(0, 1)).flatMap(
    snapshot.choices,
  );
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
  const english = /[a-z]/.test(term);
  for (const item of entries) {
    if (item === exact) continue;
    const gloss = english ? item.gloss.toLowerCase() : "";
    const variants = english ? item.glosses : undefined;
    if (
      item.word === term ||
      gloss === term ||
      variants?.some((g) => g.toLowerCase() === term)
    )
      direct.push(item);
    else if (
      item.word.startsWith(term) ||
      gloss.startsWith(term) ||
      variants?.some((g) => g.toLowerCase().startsWith(term))
    )
      prefix.push(item);
    else if (
      contains &&
      (item.word.includes(term) ||
        gloss.includes(term) ||
        variants?.some((g) => g.toLowerCase().includes(term)))
    )
      inside.push(item);
    else if (item.root === term) roots.push(item);
  }
  return direct.concat(prefix, inside, roots);
}
