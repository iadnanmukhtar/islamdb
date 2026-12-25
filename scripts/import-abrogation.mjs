// node --import tsx scripts/import-abrogation.mjs nasekh-book-2391.json.gz
import { publish } from "./store-quranpedia.ts";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const archive = await readFile(process.argv[2]);
const sha256 = createHash("sha256").update(archive).digest("hex");
assert.equal(sha256, "7578044ff1c6e5d3d7c00fb11711d4c20f5f88819af1c94d8602781a10e2ba27");
const { book, ayahs, license } = JSON.parse(gunzipSync(archive));
const entries = {};
for (const { surah, ayah, content } of ayahs) {
  const ref = surah + ":" + ayah;
  assert(!entries[ref] && content.length === 1, ref);
  const { text, page } = content[0];
  // Only these fixed tags may be rendered as HTML.
  assert(text.trim() && !text.replace(/<br>|<span class="(?:book-ayah text-primary|surah-ref)">|<\/span>/g, "").includes("<"), ref);
  entries[ref] = { page, text };
}
assert.equal(Object.keys(entries).length, 182);
const data = {
  source: "https://quranpedia.net/dumps/nasekh-book-2391.json.gz",
  version: license.version, sha256, title: book.name, author: book.author.ar_name,
};
await publish("abrogation", data, entries);
