// node scripts/import-quran-qiraat.mjs [directory of cached pages named 2.html, 2-page-2.html, ...]
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { load } from "cheerio";

const verses = {};
const clean = (node) => node.text().replace(/\s+/g, " ").trim();
let pages = 0, groups = 0, words = 0;
for (let surah = 1; surah <= 114; surah++) {
  const ids = new Set([String(surah)]);
  for (const id of ids) {
    const source = 'https://surahquran.com/mushaf-qeraat-' + id + '.html';
    let html;
    if (process.argv[2]) {
      html = await readFile(process.argv[2] + '/' + id + '.html', 'utf8');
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
        words++;
      });
    });
    for (const key of $('.qr-w[data-k]').toArray().map(el => $(el).attr('data-k'))) assert(seen.has(key), source + key);
  }
}
assert.equal(Object.keys(verses).length, 6236);
for (const entries of Object.values(verses)) entries.sort((a,b) => a.position - b.position);
const dir = new URL('../var/qiraat/', import.meta.url);
await mkdir(dir, {recursive:true});
for (const [ref, items] of Object.entries(verses)) {
  const target = new URL(ref.replace(":", "-") + ".json", dir);
  const tmp = target.pathname + "." + process.pid + ".tmp";
  await writeFile(tmp, JSON.stringify(items));
  await rename(tmp, target);
}
console.log({pages, groups, words, withNotes: Object.values(verses).filter(v=>v.length).length});
