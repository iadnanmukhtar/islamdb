// node --import tsx scripts/map-quran-corpus.mjs
import { connection, root } from "./config.ts";
import { corpusAliases, corpusKey, dictionaryKey } from "../shared/dictionary-key.ts";
import mysql from "mysql2/promise";
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
const check = process.argv[2] === "--check";
const expected =
  process.argv[2] === "--expect-changes" ? Number(process.argv[3]) : undefined;
if (expected !== undefined)
  assert(Number.isSafeInteger(expected) && expected >= 0);
assert.deepEqual(
  process.argv.slice(2),
  check
    ? ["--check"]
    : expected === undefined
      ? []
      : ["--expect-changes", String(expected)],
);
const tokens = JSON.parse(
  await readFile(root + "/var/dictionary/corpus.json", "utf8"),
);
const aliases = corpusAliases(tokens);
const db = await mysql.createConnection(connection);
try {
  const [source] = await db.query(
    "SELECT id,surah,ayah,word,text,meaning_en FROM quran_corpus_words WHERE ayah>0 ORDER BY surah,ayah,word",
  );
  assert.equal(tokens.length, source.length);
  const numbered = source.map(({ id, ...row }, i) => {
    const { simple, root, ...token } = tokens[i];
    assert.deepEqual(token, row);
    const word = corpusKey(tokens[i], aliases);
    assert(word);
    return [id, word];
  });
  // The five introductory words are outside the numbered import. Link
  // only to spellings already present in the numbered corpus.
  const [intro] = await db.query(
    "SELECT id,text FROM quran_corpus_words WHERE surah=1 AND ayah=0 ORDER BY word",
  );
  const spellings = new Set(numbered.map(([, word]) => word));
  const opening = intro.map(({ id, text }) => {
    const word = dictionaryKey(text);
    assert(spellings.has(word), `No numbered Quran form for ${text}`);
    return [id, word];
  });
  const mappings = [...opening, ...numbered];
  if (!check && expected === undefined)
    await db.query(`CREATE TABLE IF NOT EXISTS quran_dictionary_corpus (
 corpus_word_id INT PRIMARY KEY,
 dictionary_word VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
 INDEX(dictionary_word)
 ) ENGINE=InnoDB`);
  const readMappings = () =>
    db.query(
      "SELECT w.id,d.dictionary_word FROM quran_corpus_words w LEFT JOIN quran_dictionary_corpus d ON d.corpus_word_id=w.id WHERE w.ayah>0 OR (w.surah=1 AND w.ayah=0) ORDER BY w.surah,w.ayah,w.word",
    );
  await db.beginTransaction();
  const [current] = await readMappings();
  assert.equal(current.length, mappings.length);
  const changes = mappings.filter(([id, word], i) => {
    assert.equal(id, current[i].id);
    return word !== current[i].dictionary_word;
  });
  console.log({
    checked: current.length,
    changed: changes.length,
    opening: changes.filter(([id]) => intro.some((row) => row.id === id)),
  });
  if (expected !== undefined) assert.equal(changes.length, expected);
  if (!check && changes.length) {
    const dir = root + "/var/dictionary-backups";
    await mkdir(dir, { recursive: true });
    const backup = dir + "/map-" + Date.now() + ".json";
    await writeFile(backup, JSON.stringify(current), { flag: "wx" });
    console.log({ backup });
    for (let i = 0; i < changes.length; i += 2000)
      await db.query(
        "INSERT INTO quran_dictionary_corpus VALUES ? ON DUPLICATE KEY UPDATE dictionary_word=VALUES(dictionary_word)",
        [changes.slice(i, i + 2000)],
      );
    const [saved] = await readMappings();
    assert.deepEqual(
      saved.map((r) => [r.id, r.dictionary_word]),
      mappings,
    );
  }
  await db.commit();
  if (!check) console.log({ verified: mappings.length });
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
