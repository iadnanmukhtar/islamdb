import { gharibSearchEntries } from "../quran/gharib.js";
import mushafBooks from "../quran/services/QuranMushafBooks.js";
import { logFailure } from "../../logFailure.js";
import { dictionaryCommentary } from "../../../shared/dictionary-commentary.js";
import {
  dictionaryEditId,
  dictionaryKey,
  foldHamzah,
  dictionaryPath,
} from "../../../shared/dictionary-key.js";
import {
  dictionaryCatalog,
  dictionaryDetails,
  lookupDictionaryWord,
  type WordDetail,
} from "../quran/dictionary.js";
import { maxSearchResults, normalize, snippet } from "./searchService.js";

function terms(value: string): string[] {
  return foldHamzah(normalize(value)).match(/[\p{L}\p{N}]+/gu) ?? [];
}

// A quoted phrase must stay within a single field, even between two glosses.
function searchableFields(fields: string[]) {
  return " " + fields.map((s) => terms(s).join(" ")).join(" | ") + " ";
}

// Start the scan at a letter instead of matching a space at every word.
// The needle includes the trailing space. Check the leading boundary here.
function containsTerm(text: string, needle: string) {
  for (let i = text.indexOf(needle); i !== -1; i = text.indexOf(needle, i + 1))
    if (text[i - 1] === " ") return true;
  return false;
}

export function dictionaryDocument(item: WordDetail) {
  const parts = dictionaryCommentary(item);
  const details = [
    ...parts.contexts.map((q) =>
      [q.phrase, q.text, q.attribution].filter(Boolean).join(" "),
    ),
    ...(item.gharib ?? []).map(g => [g.text, g.meaning, g.source].join(" ")),
    ...parts.linguistic,
    ...parts.quranic,
    item.morphology,
    ...parts.commentary,
    ...parts.scholars.map((q) =>
      [q.text, q.attribution].filter(Boolean).join(" "),
    ),
    ...parts.benefits,
    ...(item.statistics ?? []),
  ].filter((s): s is string => !!s);
  const english = [
    ...new Set([item.gloss, ...(item.glosses ?? [])].filter(Boolean)),
  ];
  return {
    word: item.word,
    spelling: foldHamzah(item.word),
    foldedRoot: foldHamzah(item.root),
    path: item.path,
    part: item.part,
    headword: item.headword,
    root: item.root,
    english,
    arabic: item.arabic ? [item.arabic, ...details] : details,
    glosses: english.map((value) => value.toLowerCase()),
    primary: searchableFields([
      item.word,
      item.headword,
      item.root,
      ...english,
      item.arabic || "",
    ]),
    details: searchableFields(details),
  };
}
type WordDocument = ReturnType<typeof dictionaryDocument>;

// Reuse the local import checkpoints. Only the newly published word files
// need reading when the bulk importer advances.
let documents = new Map<string, WordDocument>();
let corrected = new Map<string, WordDocument[]>();
let citationHeadings: WordDocument[] = [];
type Catalog = Awaited<ReturnType<typeof dictionaryCatalog>>;
let snapshot: Catalog | undefined;
const alphabet = new Intl.Collator("ar");
let updating: Promise<void> | undefined;
async function baseDocuments(latest: Catalog) {
  const { catalog, imported, batchSize } = latest;
  if (snapshot?.catalog === catalog) return documents;
  const next = new Map<string, WordDocument>();
  const pending = [];
  for (const item of catalog.values()) {
    const prev = documents.get(item.word);
    if (prev && snapshot?.imported.has(item.word) === imported.has(item.word))
      next.set(item.word, prev);
    else if (imported.has(item.word)) pending.push(item);
    else next.set(item.word, dictionaryDocument(item));
  }
  for (let i = 0; i < pending.length; i += batchSize) {
    const batch = await dictionaryDetails(pending.slice(i, i + batchSize));
    for (const item of batch) next.set(item.word, dictionaryDocument(item));
  }
  // Stable alphabetical ties only need sorting once per import checkpoint.
  return new Map([...next].sort(([a], [b]) => alphabet.compare(a, b)));
}

async function refresh() {
  const latest = await dictionaryCatalog();
  if (snapshot?.catalog === latest.catalog && snapshot.edits === latest.edits) return;
  const [base, glossary] = await Promise.all([baseDocuments(latest), gharibSearchEntries()]);
  const updated = new Map<string, WordDocument[]>();
  for (const [path, changes] of latest.edits) {
    const existing = corrected.get(path);
    if (existing && snapshot?.catalog === latest.catalog && snapshot.edits.get(path) === changes) {
      updated.set(path, existing);
      continue;
    }
    const [word, sense] = dictionaryEditId(path).split(":");
    const row = (await lookupDictionaryWord(word, sense))?.item;
    if (!row?.forms) continue;
    updated.set(path, row.forms.map(form => dictionaryDocument({
      ...row, ...form, path, forms: [form], arabic: form.meaning[0],
      morphology: form.morphology[0], contexts: undefined,
    })));
  }
  // Index the citation gloss against this sense only. Keep the original
  // document for searches by Quran spelling and occurrence translation.
  const headings: WordDocument[] = [];
  for (const choice of latest.citationHeadings()) {
    const doc = base.get(choice.word);
    if (!doc) continue;
    headings.push({
      ...doc,
      path: choice.path,
      spelling: foldHamzah(dictionaryKey(choice.headword)),
      primary: searchableFields([choice.headword, choice.gloss]),
      details: "",
      glosses: [choice.gloss.toLowerCase()],
      english: [choice.gloss],
    });
  }
  for (const group of latest.gharibGroups()) {
    const gharib = glossary.get(group.lemma.normalize("NFC"));
    const item = latest.catalog.get(group.primary);
    if (!item || !gharib?.length || updated.has(group.path)) continue;
    const doc = dictionaryDocument({ ...item, path: group.path, gharib });
    headings.push({ ...doc, primary: "", glosses: [], details: searchableFields(gharib.map(g => g.meaning)) });
  }
  citationHeadings = headings;
  documents = base;
  corrected = updated;
  snapshot = latest;
}

function* searchDocuments() {
  for (const entries of corrected.values()) yield* entries;
  yield* documents.values();
  yield* citationHeadings;
}

export function dictionaryQuery(query: string, resolve?: Catalog["resolve"]) {
  const literal = query.replaceAll('"', "");
  const word = literal.length <= 100 && resolve?.(literal)?.word;
  if (!word) return query;
  return query.includes('"') ? '"' + word + '"' : word;
}

export function rankWordDocuments(
  input: Iterable<WordDocument>,
  query: string,
) {
  const tokens = terms(query);
  if (!tokens.length || !/\p{L}/u.test(query)) return [];
  const literal = dictionaryKey(query.replaceAll('"', ""));
  const spelling = foldHamzah(literal);
  const phrase = tokens.join(" ") + " ";
  const words = [...new Set(tokens)].map((t) => t + " ");
  const quoted = query.includes('"');
  const contains =
    !quoted &&
    tokens.length === 1 &&
    literal.length >= 2 &&
    /\p{Script=Arabic}/u.test(literal);
  const english = /[a-z]/.test(literal);
  const buckets: WordDocument[][] = Array.from({ length: 8 }, () => []);
  for (const doc of input) {
    let rank: number;
    if (doc.word === literal) rank = 0;
    else if (doc.spelling === spelling) rank = 1;
    else if (
      doc.foldedRoot === spelling ||
      (english && doc.glosses.includes(literal))
    )
      rank = 2;
    else if (contains && doc.spelling.startsWith(spelling)) rank = 3;
    else if (contains && doc.spelling.includes(spelling)) rank = 4;
    else if (containsTerm(doc.primary, phrase)) rank = 5;
    else if (containsTerm(doc.details, phrase)) rank = 6;
    else if (
      !quoted &&
      tokens.length > 1 &&
      words.every(
        (w) => containsTerm(doc.primary, w) || containsTerm(doc.details, w),
      )
    )
      rank = 7;
    else continue;
    if (buckets[rank].length < maxSearchResults) buckets[rank].push(doc);
  }
  return buckets.flat().slice(0, maxSearchResults);
}

export async function dictionaryResults(query: string) {
  if (!/\p{L}/u.test(query)) return { query, words: [] };
  await (updating ??= refresh()
    .catch((error) => {
      // Keep the last successful snapshot available during a failed import.
      logFailure("Dictionary search refresh failed", error);
    })
    .finally(() => {
      updating = undefined;
    }));
  const resolved = dictionaryQuery(query, snapshot?.resolve);
  const choices = snapshot?.choicesFor(query.replaceAll('"', ""));
  const matches = new Map<string, WordDocument>();
  for (const doc of rankWordDocuments(searchDocuments(), resolved)) {
    const item = snapshot?.catalog.get(doc.word);
    if (!item || !choices) continue;
    for (const choice of choices(item)) {
      if (doc.path ? doc.path !== choice.path : corrected.has(choice.path)) continue;
      if (!matches.has(choice.path))
        matches.set(choice.path, {
          ...doc,
          path: choice.path,
          part: choice.part,
          headword: choice.headword,
          english: [choice.gloss, ...doc.english],
          glosses: [choice.gloss.toLowerCase(), ...doc.glosses],
        });
    }
    if (matches.size >= maxSearchResults) break;
  }
  return {
    query: resolved,
    words: [...matches.values()].slice(0, maxSearchResults),
  };
}

export function wordResult(doc: WordDocument, query: string) {
  const url = doc.path || dictionaryPath(doc.word);
  const words = terms(query);
  const phrase = words.join(" ") + " ";
  function excerpt(lines: string[]) {
    let best = "",
      score = 0;
    for (const line of lines) {
      const tokens = terms(line);
      if (
        words.length > 1 &&
        containsTerm(" " + tokens.join(" ") + " ", phrase)
      )
        return line;
      const weight = words.filter((w) => tokens.includes(w)).length;
      if (weight > score) {
        best = line;
        score = weight;
      }
      if (words.length === 1 && weight) break;
    }
    return best;
  }
  const literal = dictionaryKey(query.replaceAll('"', ""));
  const en =
    doc.english[doc.glosses.indexOf(literal)] ||
    excerpt(doc.english) ||
    doc.english[0] ||
    "";
  const definition =
    doc.word === literal ? doc.arabic[0] : excerpt(doc.arabic) || doc.arabic[0];
  const ar = [doc.root === literal ? doc.root : "", definition]
    .filter(Boolean)
    .join(" · ");
  const dictionaryName = mushafBooks.data()?.dictionary.name_en ?? "Quran Dictionary";
  return {
    id: "dictionary:" + (doc.path || doc.word),
    corpus: "catalog",
    kind: dictionaryName,
    url,
    ayahs: [],
    titleAr: snippet(doc.headword, query, true),
    titleEn: snippet(
      [en || dictionaryName, doc.part].filter(Boolean).join(" · "),
      query,
      true,
    ),
    fragments: ar ? [{ lang: "ar", html: snippet(ar, query) }] : [],
  };
}

// Place the first word on the first page without letting common dictionary
// terms displace all scripture hits. Merge before pagination for stable offsets.
export function interleaveWords<T, U>(hits: T[], words: U[], leadingHits = 0) {
  const result: ({ hit: T } | { word: U })[] = [];
  let i = 0;
  for (const hit of hits) {
    if (result.length % 10 === leadingHits && i < words.length)
      result.push({ word: words[i++] });
    result.push({ hit });
  }
  for (; i < words.length; i++) result.push({ word: words[i] });
  return result;
}
