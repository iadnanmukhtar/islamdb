// node --import tsx scripts/import-quran-qiraat.mjs [directory of cached pages named 2.html, 2-page-2.html, ...]
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import mysql from "mysql2/promise";
import { connection } from "./config.ts";
import { setTimeout as wait } from "node:timers/promises";
import { load } from "cheerio";

const verses = {};
const clean = (node) => node.text().replace(/\s+/g, " ").trim();
let pages = 0, groups = 0;
const [input, directory] = process.argv.slice(2);
if (input === "--from-json") {
  // One-time migration of the original per-ayah export.
  assert(directory, "Supply the directory containing the original ayah JSON files");
  for (const name of await readdir(directory)) {
    if (!/^\d+-\d+\.json$/.test(name)) continue;
    verses[name.slice(0, -5).replace("-", ":")] = JSON.parse(await readFile(join(directory, name), "utf8"));
  }
} else {
  await scrape(input);
}

async function scrape(input) {
  for (let surah = 1; surah <= 114; surah++) {
    const ids = new Set([String(surah)]);
    for (const id of ids) {
      const source = 'https://surahquran.com/mushaf-qeraat-' + id + '.html';
      let html;
      if (input) {
        html = await readFile(input + '/' + id + '.html', 'utf8');
      } else {
        await wait(1000);
        const response = await fetch(source);
        assert(response.ok, source);
        html = await response.text();
      }
      const $ = load(html);
      pages++;
      for (const [,key] of html.matchAll(/mushaf-qeraat-(\d+-page-\d+)\.html/g))
        if (key.startsWith(surah + '-page-')) ids.add(key);
      assert($('.tq-v[data-n]').length, source);
      $('.tq-v[data-n]').each((_, el) => {
        const ref = surah + ':' + $(el).attr('data-n');
        verses[ref] ??= [];
      });
      const seen = new Set();
      $('details.qr-d').each((_, el) => {
        const row = $(el);
        const sections = row.find('.qr-db').children().toArray().map(child => {
          const section = $(child);
          const label = clean(section.children('b'));
          const lines = section.find('li').toArray().map(li => clean($(li)));
          if (!lines.length) {
            section.children('b').remove();
            lines.push(clean(section));
          }
          assert(label && lines.every(Boolean), source);
          return { label, lines };
        });
        assert(sections.length, source);
        groups++;
        row.find('.qr-wc').each((_, link) => {
          const key = $(link).attr('data-k');
          const [ayah, position] = key.split(':').map(Number);
          const ref = surah + ':' + ayah;
          $(link).find('small').remove();
          const word = clean($(link)).replace(/[﴿﴾]/g, '');
          if (seen.has(key) && verses[ref].some(entry => entry.position === position && entry.sections === sections)) return;
          assert(position && verses[ref] && !seen.has(key), source + '#' + key);
          seen.add(key);
          verses[ref].push({position, word, source: source + '#' + $(link).attr('id'), sections});
        });
      });
      for (const key of $('.qr-w[data-k]').toArray().map(el => $(el).attr('data-k'))) assert(seen.has(key), source + key);
    }
  }
}

assert.equal(Object.keys(verses).length, 6236);
let words = 0;
for (const [ref, entries] of Object.entries(verses)) {
  assert(Array.isArray(entries), ref);
  entries.sort((a, b) => a.position - b.position);
  let previous = 0;
  for (const entry of entries) {
    assert(Number.isInteger(entry.position) && entry.position > previous, ref);
    assert(typeof entry.word === "string" && entry.source && entry.sections?.length, ref);
    for (const { label, lines } of entry.sections) {
      assert(label && lines.length && lines.every(line => typeof line === "string" && line.trim()), ref);
    }
    previous = entry.position;
    words++;
  }
}
assert(words > 0);
const db = await mysql.createConnection({ ...connection, charset: "utf8mb4" });
try {
  const [canonical] = await db.query(
    "SELECT num FROM hadiths WHERE bookId=0 AND numInChapter>0 ORDER BY h1,numInChapter",
  );
  assert.deepEqual(new Set(canonical.map(row => row.num)), new Set(Object.keys(verses)));
  const records = canonical.map(({ num }) => [...num.split(":").map(Number), JSON.stringify(verses[num])]);
  await db.query(`CREATE TABLE IF NOT EXISTS quran_qiraat_rules (
    surah TINYINT UNSIGNED NOT NULL,
    ayah SMALLINT UNSIGNED NOT NULL,
    readings JSON NOT NULL,
    PRIMARY KEY (surah, ayah)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  // Include empty arrays so a verse without variants differs from a missing import.
  await db.beginTransaction();
  for (let i = 0; i < records.length; i += 200) {
    await db.query(
      "INSERT INTO quran_qiraat_rules (surah,ayah,readings) VALUES ? AS incoming ON DUPLICATE KEY UPDATE readings=incoming.readings",
      [records.slice(i, i + 200)],
    );
  }
  const [saved] = await db.query("SELECT surah, ayah, readings FROM quran_qiraat_rules");
  assert.equal(saved.length, records.length);
  for (const { surah, ayah, readings } of saved) {
    const ref = surah + ":" + ayah;
    assert.deepEqual(readings, verses[ref], ref);
  }
  await db.commit();
  console.log({ pages, groups, words, ayat: saved.length, withNotes: saved.filter(row => row.readings.length).length });
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
