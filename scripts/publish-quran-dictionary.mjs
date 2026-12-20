// node --import tsx scripts/publish-quran-dictionary.mjs [--save | --verify]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import mysql from "mysql2/promise";
import { connection, root } from "./config.ts";
import { dictionaryKey } from "../shared/dictionary-key.ts";
import { sourceWord, verifySourceReferences } from "./dictionary-source.mjs";

const mode = process.argv[2];
assert(
  [undefined, "--save", "--verify"].includes(mode) && process.argv.length <= 3,
);
const dir = join(root, "var/dictionary");
const read = async (file) =>
  JSON.parse(await readFile(join(dir, file + ".json"), "utf8"));
const index = await read("index");
const expected = new Map();
for (const { word, headword, gloss, root } of index) {
  assert(
    /^[\p{Script=Arabic} ]+$/u.test(word) && dictionaryKey(word) === word,
    word,
  );
  assert(!expected.has(word), "Duplicate dictionary entry " + word);
  const { url, ...detail } = await read("word-" + word);
  assert.equal(
    decodeURIComponent(new URL(url).pathname),
    "/Word-Meaning-" + sourceWord(word) + ".html",
  );
  assert(headword && gloss && detail.arabic?.trim(), word);
  verifySourceReferences(word, detail.statistics);
  assert.deepEqual(
    { headword, gloss, root },
    {
      headword: detail.headword,
      gloss: detail.gloss,
      root: detail.root,
    },
    word,
  );
  expected.set(word, detail);
}
// A bulk import writes partial checkpoints. Never publish one as the full dictionary.
assert(
  expected.size >= 14915 && expected.get("وهن")?.commentary?.length,
  "Incomplete dictionary",
);
console.log({ validated: expected.size });
if (mode) {
  const db = await mysql.createConnection(connection);
  try {
    if (mode === "--save")
      await db.query(`CREATE TABLE IF NOT EXISTS quran_dictionary_entries (
        word VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin PRIMARY KEY,
        detail JSON NOT NULL
      ) ENGINE=InnoDB`);
    await db.beginTransaction();
    // Existing entries are immutable here. Re-running can fill gaps, never overwrite edits.
    const [existing] = await db.query(
      "SELECT word FROM quran_dictionary_entries",
    );
    const saved = new Set(existing.map(({ word }) => word));
    const missing = [...expected.keys()].filter((word) => !saved.has(word));
    if (mode === "--save") {
      for (let i = 0; i < missing.length; i += 250) {
        const batch = missing.slice(i, i + 250);
        await db.query(
          "INSERT INTO quran_dictionary_entries (word,detail) VALUES ?",
          [batch.map((word) => [word, JSON.stringify(expected.get(word))])],
        );
      }
    }
    let last = "",
      verified = 0;
    for (;;) {
      const [batch] = await db.execute(
        "SELECT word,detail FROM quran_dictionary_entries WHERE word > ? ORDER BY word LIMIT 500",
        [last],
      );
      if (!batch.length) break;
      for (const { word, detail } of batch) {
        assert.deepEqual(
          detail,
          expected.get(word),
          "Published entry differs for " + word,
        );
        last = word;
        verified++;
      }
    }
    assert.equal(verified, expected.size);
    await db.commit();
    console.log({ inserted: missing.length, verified });
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    await db.end();
  }
}
