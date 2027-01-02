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

test("one indexed report keeps every public number, scoped notes and the source grade", async t => {
  const { toDocument } = await import("../server/features/search/searchService.js");
  const { hadithSearchScope, projectSearchHits } = await import("../server/features/search/hadithSearch.js");
  const { indexSources } = await import("../server/features/search/sources.js");
  const catalog = runtime.booksByAlias;
  const previousBooks = runtime.books;
  t.after(() => { runtime.booksByAlias = catalog; runtime.books = previousBooks; });
  runtime.booksByAlias = new Map(["bukhari", "riyad", "nawawi40"].map(alias => [
    alias, { alias, type: "hadith", virtual: Number(alias !== "bukhari") } as import("mysql2").RowDataPacket,
  ]));
  runtime.books = [...runtime.booksByAlias.values()];
  const notes = { ar: "اعْتِزَالِ النِّسَاءِ", en: "Rolling up his sleeves." };
  const row = {
    sourceId: 42, corpus: "hadith", book: "bukhari", url: "/bukhari:2024", title: "Bukhari 2024",
    original: "The last ten nights", sourceNotes: "Source annotation",
    reportGrades: { grades: [], opinions: [], legacy: [] }, primaryGrade: { grade_en: "Sound" },
    virtualReferences: [
      { id: "1", book: "riyad", num: "99", title: "Riyad 99", notes },
      { id: "2", book: "riyad", num: "1193", title: "Riyad 1193", notes: { ar: "الاختلاط", en: "Sleeves folded." } },
      { id: "3", book: "nawawi40", num: "1-2", title: "Nawawi 1-2", notes },
    ],
  };
  const doc = toDocument("record", row);
  assert.equal(Object.hasOwn(indexSources, "virtual"), false);
  assert.throws(() => toDocument("virtual", row), /owning hadith/);
  assert.equal(doc.id, "record_42");
  assert.deepEqual(doc.book, ["bukhari", "riyad", "nawawi40"]);
  assert.deepEqual(doc.references, ["bukhari:2024", "riyad:99", "riyad:1193", "nawawi40:1-2"]);
  assert.equal(doc.normalized_text, "the last ten nights");
  assert.match(doc.sourceText!.bukhari, /source annotation/);
  assert.match(doc.virtualText!.riyad[0], /اعتزال النساء\nrolling up his sleeves/);
  assert.equal(doc.virtualText!.riyad.length, 2);
  assert.doesNotMatch(JSON.stringify(doc.virtualReferences), /last ten nights|Sound/);
  const run = async (query: string, aliases: string[] = []) => {
    const hits = await projectSearchHits([doc], hadithSearchScope(query, aliases));
    assert.equal(hits.length, 1);
    assert.equal(hits[0].primaryGrade?.grade_en, "Sound");
    return hits[0];
  };
  const original = await run("last ten nights");
  assert.equal(original.url, "/bukhari:2024");
  assert.match(original.original, /Source annotation/);
  for (const query of ["اعتزال النساء", '"rolling up his sleeves"', "nights sleeves"]) {
    const note = await run(query);
    assert.equal(note.url, "/riyad:99");
    assert.equal(note.original, [row.original, notes.ar, notes.en].join("\n"));
  }
  assert.equal((await run("nights", ["riyad"])).url, "/riyad:99");
  assert.equal((await run("sleeves folded extra")).url, "/riyad:1193");
  assert.equal((await run("اختلاط")).url, "/riyad:1193");
  assert.equal((await run("riyad:1193")).id, "virtual_2");
  assert.equal((await run("nawawi40:1-2")).url, "/nawawi40:1-2");
  assert.equal((await run("nawawi40 ١-٢")).url, "/nawawi40:1-2");
  assert.deepEqual(hadithSearchScope("riyad:99", ["bukhari"]).filter, ["references IN []"]);
  assert.equal(hadithSearchScope("Riyad:99", null).query, "riyad:99");
  assert.deepEqual(hadithSearchScope("sleeves", ["bukhari", "riyad"]).attributes,
    ["normalized_text", "sourceText.bukhari", "virtualText.riyad"]);
  assert.deepEqual(hadithSearchScope("sleeves", ["riyad"]).attributes, ["normalized_text", "virtualText.riyad"]);
  assert.deepEqual(hadithSearchScope("sleeves", ["bukhari"]).attributes, ["title", "normalized_text", "sourceText.bukhari"]);
});

test("a hidden source is accessible only through public placements", async () => {
  const { toDocument } = await import("../server/features/search/searchService.js");
  const { hadithSearchScope, projectSearchHits } = await import("../server/features/search/hadithSearch.js");
  const row = { sourceId: 45, corpus: "hadith", hidden: 1, book: "misc", url: "/misc:5", original: "Report" };
  const doc = toDocument("record", {
    ...row, virtualReferences: [{ id: "7", book: "adhkar", num: "12a", title: "Adhkar 12a", notes: { ar: null, en: null } }],
  });
  assert.equal(doc.id, "record_45");
  assert.deepEqual(doc.references, ["adhkar:12a"]);
  assert.doesNotMatch(JSON.stringify(doc), /misc/);
  const [hit] = await projectSearchHits([doc], hadithSearchScope("Report", []));
  assert.equal(hit.id, "virtual_7");
  assert.equal(hit.url, "/adhkar:12a");
  assert.throws(() => toDocument("record", row), /Load all virtual references/);
  assert.throws(() => toDocument("record", { ...row, virtualReferences: [] }), /No public reference/);
});

test("catalog and search recognize the same subdivisions, introductions and Arabic numbers", async t => {
  const { hadithSearchScope } = await import("../server/features/search/hadithSearch.js");
  const { catalogSuggestions } = await import("../server/features/search/catalogSuggestions.js");
  const previous = runtime.books;
  t.after(() => { runtime.books = previous; });
  runtime.books = ["riyad", "nawawi40", "muslim", "suyuti"].map(alias => ({ alias, type: "hadith" }));
  for (const [query, ref] of [
    ["riyad 139a", "riyad:139a"], ["riyad ٢٦٤ب", "riyad:264b"],
    ["nawawi40 1-2", "nawawi40:1-2"], ["muslim:i001", "muslim:i001"],
    ["suyuti 1-373b-2", "suyuti:1-373b-2"],
  ]) {
    assert.equal(hadithSearchScope(query, []).reference, ref);
    const suggestions = await catalogSuggestions(query, catalogScope({}, [], []));
    assert.deepEqual(suggestions.map(s => s.url), ["/" + ref]);
  }
  // Leave an unusual subdivision to exact lookup. The fast catalog cannot
  // tell whether this is an existing report or a deleted placeholder.
  for (const query of ["riyad:139a1", "riyad:264b1", "riyad ٢٦٤ب١"]) {
    const suggestions = await catalogSuggestions(query, catalogScope({}, [], []));
    assert.deepEqual(suggestions, [], query);
    assert.ok(hadithSearchScope(query, []).reference, query);
  }
});

test("a missing printed number resolves its first variant only after an exact index miss", async t => {
  const { hadithSearchScope, scopedSearch, projectSearchHits } = await import("../server/features/search/hadithSearch.js");
  const { pool, settings } = await import("../server/db.js");
  const previous = settings.search.meilisearch, books = runtime.books, catalog = runtime.booksByAlias;
  t.after(() => { runtime.books = books; runtime.booksByAlias = catalog; settings.search.meilisearch = previous; });
  const riyad = { id: 8, alias: "riyad", type: "hadith", virtual: 1 } as import("mysql2").RowDataPacket;
  runtime.booksByAlias = new Map([["riyad", riyad]]);
  runtime.books = [riyad];
  settings.search.meilisearch = { ...previous, host: "http://meili.test", searchKey: "fixture" };
  const sql = t.mock.method(pool, "execute", async (query: string, params: unknown[]) => {
    assert.match(query, /hadiths_virtual.*[\s\S]*hadithId IS NOT NULL/);
    assert.deepEqual(params.slice(0, 2), [8, "945%"]);
    return [[{ num: "945a" }]];
  });
  const doc = { id: "record_123", sourceId: "123", book: ["bukhari", "riyad"], original: "Text",
    url: "/bukhari:4949", virtualReferences: ["1", "945a"].map((num, i) => ({
      book: "riyad", num, id: String(i), title: "Riyad " + num, notes: { ar: null, en: null },
    })) };
  const filters: string[][] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const { filter } = await new Request(input, init).json();
    filters.push(filter);
    return Response.json({ hits: filter.includes('references = "riyad:945"') ? [] : [doc] });
  });
  for (const num of ["1", "945"]) {
    const scope = hadithSearchScope("riyad:" + num, ["riyad"]);
    const result = await scopedSearch("test", scope)({ limit: 1 });
    const [hit] = await projectSearchHits(result.hits, scope);
    assert.equal(hit.url, num === "1" ? "/riyad:1" : "/riyad:945a");
    assert.equal(sql.mock.callCount(), num === "1" ? 0 : 1);
  }
  assert.deepEqual(filters, ['1','945','945a'].map(num => ['book != "en-khattab"', 'references = "riyad:' + num + '"']));
  const scope = hadithSearchScope("riyad:945a", ["riyad"]);
  const stale = { ...doc, virtualReferences: doc.virtualReferences.slice(0, 1) };
  assert.deepEqual(await projectSearchHits([stale as import("../server/features/search/searchService.js").Document], scope), []);
});

test("book ordinal breaks catalog ties before the suggestion cutoff", t => {
  const previous = runtime.books;
  t.after(() => { runtime.books = previous; });
  runtime.books = [
    ...Array.from({ length: 11 }, (_, i) => ({
      type: "hadith", alias: "collection-" + i, name_en: "Reports " + i, ordinal: String(11 - i),
    })),
    { type: "hadith", alias: "exact", name_en: "Reports", ordinal: 99 },
  ];
  const all = catalogScope({}, [], []);
  const expected = ["exact", ...Array.from({ length: 11 }, (_, i) => "collection-" + (10 - i))];
  assert.deepEqual(matchingBooks("Reports", "en", all).map(book => book.alias), expected);
  assert.deepEqual(bookSuggestions("Reports", all).map(book => book.url),
    expected.slice(0, 10).map(alias => "/" + alias));
});

test("a physical collection searches its linked notes independently of the original", async () => {
  const { toDocument } = await import("../server/features/search/searchService.js");
  const doc = toDocument("record", {
    sourceId:42, corpus:"hadith", book:"source", url:"/source:7", title:"Source 7",
    original:"Shared text", sourceNotes:"Original annotation",
    virtualReferences:[{id:"3",book:"mixed",physicalBook:true,num:"1a",title:"Mixed 1a",
      notes:{ar:null,en:"Collection annotation"}}],
  });
  assert.deepEqual(doc.references, ["source:7","mixed:1a"]);
  assert.match(doc.sourceText!.mixed, /collection annotation/);
  assert.doesNotMatch(doc.sourceText!.mixed, /original annotation/);
  assert.doesNotMatch(doc.sourceText!.source, /collection annotation/);
});
