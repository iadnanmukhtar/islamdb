// node --import tsx scripts/import-rhetoric.mjs notes.json.gz [--apply]
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { pool, rows } from "../server/db.ts";
import { publish } from "./store-quranpedia.ts";

const archive = await readFile(process.argv[2]);
const sha256 = createHash("sha256").update(archive).digest("hex");
assert.equal(sha256, "1f501a0ff7198647b84109d4ee613b495fc95d6104ce5786541866b57ff0131c");
const { license, data } = JSON.parse(gunzipSync(archive));

// Compare prose only. Keep the source spelling, punctuation and quotations for display.
function normalize(text) {
  return text.normalize("NFKC").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/[^ء-ي]/g, "");
}
const prose = text => normalize(text.replace(/[﴿{][^﴾}]*[﴾}]/g, ""));
const passages = new Map();
try {
  const existing = await rows(`SELECT surah,ayahFrom,ayahTo,text FROM hadiths_commentary c
    JOIN books b ON b.id=c.bookId WHERE b.alias='tadabbur-wa-amal'`);
  for (const row of existing) {
    const text = prose(row.text);
    for (let i=row.ayahFrom; i<=row.ayahTo; i++) {
      const ref = row.surah + ":" + i;
      passages.set(ref, (passages.get(ref) || "") + " " + text);
    }
  }
  assert(passages.size >= 6236);
} finally {
  await pool.end();
}

function overlaps(body, passage) {
  if (body.length < 45) return body.length >= 20 && passage.includes(body);
  for (let start = 0; start + 45 <= body.length; start += 10) {
    if (passage.includes(body.slice(start, start + 45))) return true;
  }
  return false;
}

const entries = {};
const retained = new Set();
const held = new Set();
for (const {surah, ayah, notes} of data) {
  const ref = surah + ":" + ayah;
  const seen = new Map();
  for (const note of notes) {
    if (note.category.name !== "بلاغة القرآن") continue;
    const {id, author, ar_note: text, book} = note;
    const body = prose(text || "");
    const media = note.images.length || note.youtube.length || note.websites.length;
    const passage = passages.get(ref);
    assert(passage, ref);
    // Hold short media captions and possible excerpts of the existing tafsir for review.
    if (!body || (media && body.length < 45) || normalize(author || "").includes("تدبروعمل") ||
        overlaps(body, passage)) {
      held.add(id);
      continue;
    }
    const key = normalize(text);
    if (!seen.has(key)) seen.set(key, {text, sources: []});
    seen.get(key).sources.push({id, author, book});
    retained.add(id);
  }
  if (seen.size) entries[ref] = [...seen.values()];
}
console.log({retained: retained.size, held: held.size, associations: Object.values(entries).flat().length});
await publish("rhetoric", {source:"https://quranpedia.net/dumps/notes.json.gz", version:license.version, sha256}, entries);
