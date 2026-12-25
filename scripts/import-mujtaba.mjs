// node scripts/import-mujtaba.mjs e3rab-book-180.json.gz
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { load } from "cheerio";

const archive = await readFile(process.argv[2]);
const sha256 = createHash("sha256").update(archive).digest("hex");
assert.equal(sha256, "db229aa96e433c50fa87b2cb135649314c682d5039547ec8936201d68d9fa0e2");
const { book, ayahs, license } = JSON.parse(gunzipSync(archive));
const entries = {};
for (const {surah, ayah, content} of ayahs) {
  const ref = surah + ":" + ayah;
  // Join page breaks before removing the introductory pages and numbered verse heading.
  const $ = load(content.map(c => c.text).join(" "));
  $("br").replaceWith("\n");
  const text = $.root().text();
  const number = String(ayah).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
  const heading = new RegExp("(?<![٠-٩])" + number + "\\s*[-–]\\s*[﴿{][^﴾}]*[﴾}]");
  const match = heading.exec(text);
  if (!match) {
    assert(ayah === 1 && /^سورة [^\n]+$/.test(text.trim()), ref);
    continue;
  }
  const body = text.slice(match.index + match[0].length).trim();
  assert(body && !entries[ref], ref);
  entries[ref] = body;
}
assert.equal(Object.keys(entries).length, 5895);
const source = "https://quranpedia.net/dumps/e3rab-book-180.json.gz";
await writeFile(new URL("../server/features/quran/mujtaba.json", import.meta.url),
  JSON.stringify({source, sha256, version: license.version, title: book.name, author: book.author.ar_name, entries}, null, 2)+"\n");
