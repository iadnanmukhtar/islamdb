import assert from "node:assert/strict";
import test from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { default: runtime } = await import("../server/runtime.js");
const { bookSuggestions, catalogScope, matchingBooks } = await import("../server/features/search/catalogSuggestions.js");

test("catalog suggestions and results find book and author variants within scope", (t) => {
  const previous = runtime.books;
  t.after(() => { runtime.books = previous; });
  runtime.books = [
    ...["hadith", "sirah", "sharh", "tafsir", "trans"].map((type, i) => ({
      alias: "work-" + i, type, authorShortName_en: "Al-Nawawī", author: "يحيى بن شرف النووي",
      name_en: "Work " + i, hidden: Number(type === "sharh"),
    })),
    { alias: "hidden", type: "hadith", hidden: 1, author_en: "Nawawi" },
    { alias: "bukhari", type: "hadith", title_en: "Ṣaḥīḥ al-Bukhārī", name: "صحيح البخاري",
      author_en: "Muhammad ibn Ismail", properties: {url_aliases: ["old-collection"]} },
  ];
  const all = catalogScope({}, [], []);
  for (const query of ["saheeh bukhary", "old collection", "صَحِيح البُخَارِي", "ibn ismail"]) {
    assert.deepEqual(bookSuggestions(query, all).map(b => b.url), ["/bukhari"], query);
  }
  assert.equal(matchingBooks("النَّوَوِيّ", "ar", all).length, 5);
  assert.equal(bookSuggestions("Nawawy", all).length, 5);
  assert.deepEqual(bookSuggestions("Nawawi", catalogScope({}, ["sharh"], [])).map(b => b.url), ["/sharh/work-2"]);
  assert.deepEqual(bookSuggestions("Nawawi", catalogScope({}, [], ["work-4"])).map(b => b.url), ["/quran/work-4"]);
});

test("fast catalog resolves book, ayah, division and page references without the text index", async t => {
  const { catalogSuggestions, withQuranMushafPages } = await import("../server/features/search/catalogSuggestions.js");
  const { default: divisions } = await import("../server/features/quran/services/QuranTocSubdivisions.js");
  const { default: mushaf } = await import("../server/features/quran/services/QuranMushaf.js");
  const previous = runtime.books;
  const surahs = runtime.surahs.slice();
  t.after(() => {
    runtime.books = previous;
    runtime.surahs.splice(0, runtime.surahs.length, ...surahs);
  });
  runtime.books = [{ alias: "bukhari", type: "hadith", name_en: "Ṣaḥīḥ al-Bukhārī" }];
  runtime.surahs.push({
    num: 2, name_en: "Al-Baqarah", name_ar: "البقرة", ayahs: 286, alias: "baqarah",
    aliases: ["al-baqarah", "baqara", "البقرة"], revelation: null, revelation_en: "", revelation_ar: "",
  });
  t.mock.method(divisions, "juzRows", async () => [{num: 30, start: "78:1"}]);
  t.mock.method(divisions, "manzilRows", async () => [{num: 5, start: "26:1"}]);
  t.mock.method(mushaf, "info", async () => ({number_of_pages: 604}));
  t.mock.method(mushaf, "referenceMappings", async () => new Map([["3:46", {first: 56, last: 56}]]));
  const all = catalogScope({}, [], []);
  const paths = async (q: string, scope = all) => (await catalogSuggestions(q, scope)).map(r => r.url);
  for (const q of ["bukhari:100", "bukhari 100", "sahih bukhari 100"])
    assert.deepEqual(await paths(q), ["/bukhari:100"], q);
  for (const q of ["quran:2:255", "2:255", "البقرة:٢٥٥", ...["Baqarah", "baqara", "Al-Baqarah"].flatMap(name =>
    ["quran:" + name + ":255", name + ":255", name + " 255", "Surah " + name + " 255",
      name + " 2:255", "Surah " + name + " 2:255"])])
    assert.deepEqual(await paths(q), ["/quran:2:255"], q);
  for (const q of ["juz 30", "sipara 30", "siparah 30"])
    assert.deepEqual(await paths(q), ["/quran:78:1"], q);
  assert.deepEqual(await paths("manzil 5"), ["/quran:26:1"]);
  for (const q of ["page 56", "quran page 56"]) {
    assert.deepEqual(await paths(q), ["/quran/page/56"]);
    const [row] = await withQuranMushafPages(await catalogSuggestions(q, all));
    assert.equal(row.ref, "quran:3:46");
    assert.equal(row.mushaf_page, 56);
  }
  for (const q of ["Baqarah 3:255", "2:287", "2:0", "juz 31", "manzil 8", "page 605"])
    assert.deepEqual(await paths(q), [], q);
  assert.deepEqual(await paths("2:255", catalogScope({}, ["hadith"], [])), []);
  assert.deepEqual(await paths("bukhari:100", catalogScope({}, ["quran"], [])), []);
  assert.deepEqual(await paths("2:255-256"), ["/quran:2:255-256"]);
});

test("general search keeps a note-only hit once across collections and pages", async () => {
  const { filterNoteHits } = await import("../server/features/search/searchService.js");
  const notes = ["1", "2"].map(id => ({
    id, reportId: "42", notes: "Rolling up his sleeves. اعْتِزَالِ النِّسَاءِ", source: "The last ten nights",
  }));
  const hits = [{ id: "virtual_1" }, { id: "virtual_2" }, { id: "record_42" }];
  const run = (query: string) => filterNoteHits(hits, query, notes, new Set());
  assert.deepEqual(run("اعتزال النساء"), [hits[0]]);
  assert.deepEqual(run('"rolling up his sleeves"'), [hits[0]]);
  assert.deepEqual(run("last ten nights"), [hits[2]]);
  const seen = new Set<string>();
  assert.deepEqual(filterNoteHits(hits.slice(0, 1), "sleeves", notes, seen), [hits[0]]);
  assert.deepEqual(filterNoteHits(hits.slice(1), "sleeves", notes, seen), []);
  assert.deepEqual(filterNoteHits([{id: "virtual_3"}], "nights", [], new Set()), []);
});
