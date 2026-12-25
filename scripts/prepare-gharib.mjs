// node --import tsx scripts/prepare-gharib.mjs manifest.json meanings.json.gz output.json
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { gharibKey as normalize } from "../shared/gharib.ts";
import { ilYasinRef, isIlYasin } from "../shared/dictionary-key.ts";
import { pool, rows } from "../server/db.ts";

const [manifestPath, archivePath, destination] = process.argv.slice(2);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const bytes = await readFile(archivePath);
const sha256 = createHash("sha256").update(bytes).digest("hex");
assert.equal(sha256, manifest.files.find(f => f.name === "meanings.json.gz")?.sha256);
const removed = new Set(manifest.removed_books.flatMap(r => r.books));
const { data } = JSON.parse(gunzipSync(bytes));
// A written hamza may sit on the tatweel in Uthmani text. Retain the
// hamza while comparing seats, and never use these keys as lemma IDs.
const spelling = text => normalize(text.replace(/ـٔ/gu, "ء")).replace(/[ؤئ]/gu, "ء");
function alternatives(w) {
  const prefix = w.prefix1 && normalize(w.prefix1);
  const variants = new Set();
  for (const form of [w.text,w.text_alt,w.simple].filter(Boolean)) {
    const word = spelling(form);
    variants.add(word);
    // Only omit conjunctions explicitly segmented in this corpus position.
    if ((prefix === "و" || prefix === "ف") && word.startsWith(prefix))
      variants.add(word.slice(1));
  }
  return variants;
}
// Ibn al-Jawzi comments on two different readings at the same position.
// Removing the dagger alif would merge both under the Hafs lemma.
const readingVariants = new Set(["22:51 معجزين", "34:19 بعد"]);
const signature = (ref, phrase, meaning) => JSON.stringify([ref, normalize(phrase), normalize(meaning)]);

try {
  const verses = new Map();
  for (const w of await rows(`SELECT w.surah,w.ayah,w.word,w.text,w.text_alt,w.prefix1,w.lemma,d.dictionary_word AS simple
      FROM quran_corpus_words w LEFT JOIN quran_dictionary_corpus d ON d.corpus_word_id=w.id
      WHERE w.ayah>0 ORDER BY w.surah,w.ayah,w.word`)) {
    const ref = w.surah + ":" + w.ayah;
    if (!verses.has(ref)) verses.set(ref, []);
    verses.get(ref).push({...w, variants: alternatives(w)});
  }
  const existing = new Set((await rows("SELECT surah,ayah,phrase,meaning FROM quran_dictionary_maani"))
    .map(m => signature(m.surah + ":" + m.ayah, m.phrase, m.meaning)));
  const books = {};
  const entries = [];
  const totals = { linked: 0, phrase: 0, ambiguous: 0, unmatched: 0, missingLemma: 0, overlap: 0 };
  for (const {surah, ayah, meanings} of data) {
    const ref = surah + ":" + ayah;
    assert(verses.has(ref), ref);
    for (const {book_info: book, words} of meanings) {
      assert(!removed.has(Number(book.id)), "Withdrawn book " + book.id);
      books[book.id] ??= book;
      for (const {text, meaning} of words) {
        const key = normalize(text);
        // Spelling identifies candidates within this ayah only. Never index by form or root.
        let matches = verses.get(ref).filter(w => key && [w.text,w.text_alt,w.simple].some(t => t && normalize(t) === key));
        if (!matches.length && key && !key.includes(" ")) {
          const written = spelling(text);
          matches = verses.get(ref).filter(w => w.variants.has(written));
        }
        // Both written parts here form one corpus token under إِلْيَاس.
        const joinedName = ref === ilYasinRef && isIlYasin(key);
        if (joinedName) matches = verses.get(ref).filter(w => isIlYasin(normalize(w.text)));
        if (book.id === 208 && readingVariants.has(ref + " " + key)) matches = [];
        const status = !joinedName && key.includes(" ") ? "phrase" : !matches.length ? "unmatched" :
          matches.length > 1 ? "ambiguous" : !matches[0].lemma?.trim() ? "missingLemma" : "linked";
        const overlap = existing.has(signature(ref, text, meaning));
        totals[status]++;
        if (overlap) totals.overlap++;
        const target = status === "linked" ? {lemma: matches[0].lemma, word: matches[0].word} : {};
        entries.push({ref, book: book.id, text, meaning, status, overlap, ...target});
      }
    }
  }
  await writeFile(destination, JSON.stringify({source: manifest.source, version: manifest.version, sha256, books, entries}), {flag:"wx"});
  console.log(manifest.version, entries.length, totals);
} finally {
  await pool.end();
}
