// node --import tsx scripts/import-quran-dictionary.mjs [maximum new requests | --words طغى ... | --backfill-references]
import {
  dictionaryReferences,
  referenceQuery,
} from "../server/features/quran/dictionary-references.ts";
import { load } from "cheerio";
import mysql from "mysql2/promise";
import { connection, root } from "./config.ts";
import { mkdir, readdir, readFile, writeFile, rename } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import {
  corpusAliases,
  corpusKey,
  dictionaryKey as key,
} from "../shared/dictionary-key.ts";
import { alignDictionaryVerse } from "../shared/dictionary-alignment.ts";
import { sourceWord, verifySourceReferences } from "./dictionary-source.mjs";
const origin = "https://surahquran.com",
  dir = root + "/var/dictionary";
await mkdir(dir, { recursive: true });
const targeted = process.argv[2] === "--words";
const backfill = process.argv[2] === "--backfill-references";
let remaining =
  targeted || backfill ? Infinity : Number(process.argv[2] ?? Infinity);
assert(remaining > 0);
const clean = (s) => s.replace(/\s+/g, " ").trim();
async function save(name, value) {
  const file = dir + "/" + name + ".json";
  const temporary = file + "." + process.pid + ".tmp";
  await writeFile(temporary, JSON.stringify(value));
  await rename(temporary, file);
}
async function cached(name, path, parse) {
  try {
    return JSON.parse(await readFile(dir + "/" + name + ".json", "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  if (remaining <= 0) return;
  remaining--;
  await wait(1000);
  let response;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      response = await fetch(origin + path, {
        signal: AbortSignal.timeout(30000),
      });
      if (response.status < 500 && response.status !== 429) break;
      await response.body?.cancel();
    } catch (error) {
      if (attempt === 3) throw error;
    }
    await wait(30000 * 2 ** attempt);
  }
  if (response.status === 404) return;
  assert(response.ok, response.status + " " + path);
  const $ = load(await response.text());
  const data = parse($);
  if (data) await save(name, data);
  return data;
}
const db = await mysql.createConnection(connection);
const [chapters] = await db.query(referenceQuery);
assert.equal(chapters.length, 114);
const references = dictionaryReferences(chapters);
if (targeted || backfill) await db.end();
if (backfill) {
  let checked = 0,
    changed = 0;
  for (const file of await readdir(dir)) {
    if (!/^word-.*\.json$/u.test(file)) continue;
    const original = JSON.parse(await readFile(dir + "/" + file, "utf8"));
    const before = JSON.stringify(original);
    const updated = references.normalizeEntry(original);
    checked++;
    if (before === JSON.stringify(updated)) continue;
    assert.equal(
      JSON.stringify(references.normalizeEntry(structuredClone(updated))),
      JSON.stringify(updated),
      file,
    );
    await save(file.slice(0, -5), updated);
    changed++;
  }
  console.log({ checked, changed });
  process.exit();
}
async function fetchWord(w) {
  const path = "/Word-Meaning-" + encodeURIComponent(sourceWord(w)) + ".html";
  return cached("word-" + w, path, ($) => {
    const text = (s) => clean($(s).first().text());
    const headword = text(".qw-word");
    if (
      !headword ||
      decodeURIComponent($('link[rel="canonical"]').attr("href") || "") !==
        decodeURIComponent(origin + path)
    )
      return;
    $(".qw-en b").remove();
    $(".qw-blk h4,.qw-blk p,.qw-mizan dt,.qw-src li").after(" ");
    const list = (s) =>
      $(s)
        .toArray()
        .map((el) => clean($(el).text()))
        .filter(Boolean);
    const entry = references.normalizeEntry({
      headword,
      url: origin + path,
      root: text(".qw-root__t"),
      arabic: text(".qw-mean__t"),
      gloss: text(".qw-en"),
      morphology: text(".sqtp-info"),
      contexts: list(".qw-mean__list li"),
      commentary: list(".qw-aibody .qw-blk"),
      scholars: $(".qw-aibody .qw-naql")
        .toArray()
        .map((el) => ({
          text: clean($(el).find("blockquote").text()),
          attribution: clean($(el).find("figcaption").text()),
        })),
      sources: list(".qw-src"),
      statistics: list(".qw-mizan div"),
    });
    verifySourceReferences(w, entry.statistics);
    return entry;
  });
}

// Fill individual detail files without replacing a running bulk import's index.
if (targeted) {
  const requested = new Set(process.argv.slice(3).map(key));
  assert(requested.size, "Supply at least one word");
  for (const word of requested) {
    assert(/^[\p{Script=Arabic} ]+$/u.test(word), "Expected an Arabic word");
    const entry = await fetchWord(word);
    console.log({ word, available: !!entry });
    if (!entry) process.exitCode = 1;
  }
  process.exit();
}

const [rows] = await db.query(
  "SELECT surah,ayah,word,text,meaning_en,root,ayah_text_simple FROM quran_corpus_words WHERE ayah>0 ORDER BY surah,ayah,word",
);
await db.end();
assert.equal(new Set(rows.map((r) => r.surah + ":" + r.ayah)).size, 6236);
const words = new Set();
const verses = new Map();
for (const row of rows) {
  const ref = row.surah + ":" + row.ayah;
  if (!verses.has(ref)) verses.set(ref, []);
  verses.get(ref).push(row);
}
const unaligned = [];
const splitVerses = new Set();
for (const [ref, tokens] of verses) {
  const { parts, keys } = alignDictionaryVerse(
    ref,
    tokens,
    tokens[0].ayah_text_simple || "",
  );
  if (parts.length !== tokens.length) splitVerses.add(ref);
  if (!keys) unaligned.push(ref);
  for (const [i, t] of tokens.entries()) {
    delete t.ayah_text_simple;
    if (keys) t.simple = keys[i];
  }
  for (const part of parts)
    if (/^[\p{Script=Arabic}]+$/u.test(part)) words.add(part);
}
await save("corpus", rows);
await save("unaligned", unaligned);
console.log({ plainWords: words.size, unaligned: unaligned.length });
for (const letter of "ابتثجحخدذرزسشصضطظعغفقكلمنهوي") {
  const list = await cached(
    "letter-" + letter,
    "/quran-word.php?letter=" + encodeURIComponent(letter),
    ($) => {
      const links = $('main a[href*="/Word-Meaning-"]')
        .toArray()
        .map(
          (a) =>
            decodeURIComponent(a.attribs.href).match(
              /\/Word-Meaning-([\p{Script=Arabic} ]+)\.html$/u,
            )?.[1],
        )
        .filter(Boolean);
      assert(links.length, letter);
      return links;
    },
  );
  for (const w of list || []) words.add(w);
}
// Keep the original alternate spelling candidates even for resolved joins.
for (const row of rows.filter((row) =>
  splitVerses.has(row.surah + ":" + row.ayah),
))
  for (const w of key(row.text).split(/\s+/))
    if (/^[\p{Script=Arabic}]+$/u.test(w)) words.add(w);
// Alignment can join tokens (يا صالح → ياصالح). Request the exact lookup
// keys even when the source alphabet lists only the individual components.
const aliases = corpusAliases(rows);
const mapped = new Set(rows.map((row) => corpusKey(row, aliases)));
for (const word of mapped) {
  assert(/^[\p{Script=Arabic} ]+$/u.test(word), word);
  words.add(word);
}
// Include saved entries before publishing any checkpoint, then prioritize
// missing corpus forms over alternate spellings. macOS may return NFD names.
const saved = new Set(
  (await readdir(dir)).map((file) => file.normalize("NFC")),
);
const priority = (word) =>
  saved.has("word-" + word + ".json") ? 0 : mapped.has(word) ? 1 : 2;
const ordered = [...words].sort((a, b) => priority(a) - priority(b));
const index = [],
  missing = [];
let checked = 0;
for (const w of ordered) {
  if (
    checked &&
    checked % 50 === 0 &&
    remaining > 0 &&
    !saved.has("word-" + w + ".json")
  ) {
    await save("index", index);
    console.log({ checked, entries: index.length });
  }
  checked++;
  const entry = await fetchWord(w);
  if (entry)
    index.push({
      word: w,
      headword: entry.headword,
      root: entry.root,
      gloss: entry.gloss,
    });
  else missing.push(w);
}
await save("index", index);
await save("unresolved", missing);
console.log({
  tokens: rows.length,
  candidates: words.size,
  entries: index.length,
  unresolved: missing.length,
});
