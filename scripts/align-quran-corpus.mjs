// Local repair only. Run node --import tsx scripts/align-quran-corpus.mjs
// to inspect coverage. Add --apply to back up and update the saved files.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { alignDictionaryVerse } from "../shared/dictionary-alignment.ts";
import { corpusAliases, corpusKey } from "../shared/dictionary-key.ts";

const apply = process.argv[2] === "--apply";
assert.deepEqual(process.argv.slice(2), apply ? ["--apply"] : []);
const root = fileURLToPath(new URL("../var/", import.meta.url));
const dir = root + "dictionary/";
const original = await readFile(dir + "corpus.json", "utf8");
const pending = await readFile(dir + "unaligned.json", "utf8");
const tokens = JSON.parse(original);
const plain = JSON.parse(await readFile(root + "maani/plain.json", "utf8"));
const index = JSON.parse(await readFile(dir + "index.json", "utf8"));
const verses = Object.groupBy(tokens, (t) => t.surah + ":" + t.ayah);
assert.equal(tokens.length, 77429);
assert.equal(Object.keys(verses).length, 6236);
assert.equal(Object.keys(plain).length, 6236);

// Bind this one-time repair to the two audited Arabic inputs. Exclude
// generated keys so that the same check still works after the repair.
const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
assert.equal(
  digest(
    tokens.map(({ surah, ayah, word, text }) => [surah, ayah, word, text]),
  ),
  "d909a53f154a417dd7b9b7b2b46e9d1ffeeb5472962913942c8b35a31fb501dc",
  "Unexpected corpus text or positions",
);
assert.equal(
  digest(Object.keys(verses).map((ref) => [ref, plain[ref]])),
  "d4035aaafc71fa92b07d8b3dd406c4185112d12a8368461c576b401533e78f7b",
  "Unexpected plain verse text",
);

const aliases = corpusAliases(tokens);
const old = tokens.map((token) => corpusKey(token, aliases));
const repaired = [];
let added = 0;
for (const [ref, rows] of Object.entries(verses)) {
  const { parts, keys } = alignDictionaryVerse(ref, rows, plain[ref]);
  assert(keys, ref);
  assert.equal(keys.length, rows.length, ref);
  assert.deepEqual(
    keys.flatMap((key) => key.split(" ")),
    parts,
    ref,
  );
  if (rows.some((t) => !t.simple)) repaired.push(ref);
  for (const [i, token] of rows.entries()) {
    assert.equal(token.word, i + 1, ref);
    if (token.simple !== undefined) {
      assert.equal(token.simple, keys[i], ref);
    } else {
      token.simple = keys[i];
      added++;
    }
  }
}
assert.deepEqual(repaired, JSON.parse(pending));
const all = tokens.map((token) => token.simple);
const primary = new Set(all);
const components = new Set(all.flatMap((key) => key.split(" ")));
const previous = new Set(old);
const missing = (set) => index.filter((entry) => !set.has(entry.word)).length;
console.log({
  verses: Object.keys(verses).length,
  tokens: tokens.length,
  repairedVerses: repaired.length,
  added,
  changedMappings: all.filter((key, i) => key !== old[i]).length,
  joinedTokens: all.filter((key) => key.includes(" ")).length,
  primaryKeys: primary.size,
  componentWords: components.size,
  imported: index.length,
  missingBefore: missing(previous),
  missingAfter: missing(primary),
  missingIncludingComponents: index.filter(
    (entry) => !primary.has(entry.word) && !components.has(entry.word),
  ).length,
});

if (apply && added) {
  const backups = root + "dictionary-backups/";
  await mkdir(backups, { recursive: true });
  const backup = await mkdtemp(backups + "pre-alignment-");
  for (const [name, data] of [
    ["corpus", original],
    ["unaligned", pending],
  ]) {
    const file = name + ".json";
    await writeFile(backup + "/" + file, data, { flag: "wx" });
    assert.equal(await readFile(backup + "/" + file, "utf8"), data);
    assert.equal(
      await readFile(dir + file, "utf8"),
      data,
      file + " changed during repair",
    );
  }
  console.log({ backup });
  for (const [name, data] of [
    ["corpus", tokens],
    ["unaligned", []],
  ]) {
    const file = dir + name + ".json";
    const temp = file + "." + process.pid + ".tmp";
    await writeFile(temp, JSON.stringify(data), { flag: "wx" });
    await rename(temp, file);
  }
}
