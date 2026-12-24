// node scripts/import-ayah-grammar.mjs syntax.json.gz
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";

const archive = await readFile(process.argv[2]);
const sha256 = createHash("sha256").update(archive).digest("hex");
assert.equal(sha256, "4543b11a229daaa4a0fb1ae19f1fb38901da2d763804aa051d1cb7fc45768fa5");
const { data, license } = JSON.parse(gunzipSync(archive));
const source = data[0].syntax.source;
const chapters = Array.from({ length: 114 }, () => []);
let words = 0;
for (const { surah, ayah, syntax } of data) {
  assert.deepEqual(syntax.source, source);
  const chapter = chapters[surah - 1];
  assert(!chapter[ayah - 1] && syntax.sentences.length);
  // A word can straddle two sentences. Keep both sets of tokens.
  const positions = new Set(syntax.sentences.flatMap(s => s.words.map(w => w.number)));
  assert.equal(Math.max(...positions), positions.size);
  words += positions.size;
  chapter[ayah - 1] = syntax.sentences;
}
assert.equal(words, 77429);
assert.equal(chapters.flat().length, 6236);
assert.equal(chapters.reduce((n, c) => n + c.length, 0), 6236);
const output = {
  source, version: license.version, dump: "https://quranpedia.net/dumps/syntax.json.gz", sha256,
  chapters: chapters.map(c => c.map(sentences => gzipSync(JSON.stringify(sentences)).toString("base64"))),
};
await writeFile(new URL("../server/features/quran/grammar.json", import.meta.url), JSON.stringify(output, null, 2) + "\n");
