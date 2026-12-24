import assert from "node:assert/strict";
import test from "node:test";
import { readingSeed } from "../scripts/reading-seed.js";
import { pool } from "../server/db.js";
import { readingNames } from "../shared/reading-names.js";
import { riwayat } from "../shared/riwayat.js";
import { vocalizeAttribution } from "../server/features/quran/readingAttributions.js";
import mushafBooks from "../server/features/quran/services/QuranMushafBooks.js";
import { mushafSuggestions } from "../server/features/search/catalogSuggestions.js";

test("every edition opens by either title with or without vowels", async t => {
  const { names, books } = readingSeed();
  const records = [...names.values()].map(([key, arabic, name, parent_key, narrator_key]) =>
    ({ key, arabic, name, parent_key, narrator_key }));
  t.mock.method(pool, "execute", async () => [records]);
  await mushafBooks.refresh(books.map(([alias, name_en, reading], id) => ({
    id, alias, name_en, name: readingNames[alias], properties: { reading }, type: reading ? "mushaf" : "dictionary",
  })));
  const data = mushafBooks.data()!;
  assert.equal(data.regions.length, 5);
  assert.equal(data.regions.flatMap(r => r.teachers).length, 10);
  assert.equal(Object.keys(data.transmissions).length, 21);
  assert.equal(new Set(data.regions.flatMap(r => r.teachers.flatMap(t => t.readings.map(n => n.key)))).size, 19);
  assert.equal(vocalizeAttribution("الدوري: ...", mushafBooks.names()), mushafBooks.names()["narrator-duri-abu-amr"] + ": ...");
  assert.equal(mushafSuggestions("الأصبهاني", "ar").length, 1);
  const catalog = mushafBooks.catalog();
  assert.equal(new Set(catalog.map(b => b.href)).size, 21);
  for (const book of catalog) {
    for (const [query, lang] of [[book.name, "ar"], [book.name_en, "en"]] as const) {
      for (const term of [query, query.normalize("NFD").replace(/\p{M}/gu, "")]) {
        const row = mushafSuggestions(term, lang).find(r => r.url === book.href);
        assert.equal(row?.label, book.name_en + " " + book.name, term);
      }
    }
  }
  for (const [id] of riwayat) assert.match(readingNames["audio-" + id], /عَن[ِْ]/);
  assert.match(readingNames["audio-5"], /الْأَصْبَهَانِيِّ/);
  assert.equal(mushafSuggestions("Duri", "en").length, 2);
  assert.equal(mushafSuggestions("حفص", "ar").length, 2);
  assert.deepEqual(mushafSuggestions("الدوري الكسائي", "ar").map(r => r.url), ["/quran/page?riwayah=duri-kisai"]);
});

test("rule attributions use the catalog and preserve Quran text and commentary", () => {
  const display = (line: string) => vocalizeAttribution(line, readingNames);
  for (const [id] of riwayat) {
    const name = readingNames["audio-" + id];
    assert.equal(display(name.replace(/[ً-ْ]/gu, "") + ": ..."), name + ": ...");
  }
  assert.equal(display("ورش عن نافع وَأبو جعفر: قرأ (رُوحٌ)"), "وَرْشٌ عَنْ نَافِعٍ وَأَبُو جَعْفَرٍ: قرأ (رُوحٌ)");
  assert.equal(display("باقي الرواة: خلف"), "باقي الرواة: خلف");
});
