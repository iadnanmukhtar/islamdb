import { test } from "node:test";
import assert from "node:assert/strict";
import { dictionaryEditId, dictionaryPath, validDictionaryEditId } from "../shared/dictionary-key.js";
import { readerResponseTags } from "../shared/reader-body-tags.js";

process.env.NODE_ENV = "production";
process.env.ISLAMDB_MYSQL_URL = "mysql://test@127.0.0.1/islamdb_test";
const { pool } = await import("../server/db.js");
const { browseDictionary, dictionary, dictionaryCatalog, dictionaryDetails, lookupDictionaryWord } = await import(
  "../server/features/quran/dictionary.js"
);
const { lookupWord } = await import("../server/features/mcp/word.js");
const { dictionaryResults } = await import(
  "../server/features/search/dictionaryResults.js"
);

test("a release without local files serves the published dictionary with corpus and Maʿānī data", async (t) => {
  const index = [
    { word: "وهن", headword: "وَهْنٍ", gloss: "weakness", root: "وهن" },
    { word: "طغى", headword: "طَغَى", gloss: "transgressed", root: "طغي" },
  ];
  const details = [
    {
      ...index[0],
      arabic: "الوَهْن هو الضعف",
      morphology: "التحليل الصرفي: وَهَنَ: فِعْلٌ مَاضٍ",
      commentary: ["في اللغة — ضعف القوة"],
      url: "private",
    },
    { ...index[1], arabic: "تجاوز الحد" },
  ];
  const originalDetails = structuredClone(details);
  const batches: string[][] = [];
  let glossaryReads = 0;
  const edits: { entry_path: string; field: string; content: string }[] = [];
  t.mock.method(pool, "query", async (sql: string) => {
    assert.match(sql, /^CREATE TABLE IF NOT EXISTS quran_dictionary_edits/);
    return [{}];
  });
  t.mock.method(pool, "execute", async (sql: string, params: string[]) => {
    if (sql.includes("FROM quran_study_links")) {
      if (sql.includes("SELECT l.lemma")) {
        glossaryReads++;
        return [[{ surah: 19, ayah: 4, lemma: "وَهَنَ".normalize("NFC"), details: { text: "وَهَنَ", source: "معجم" }, content: "فَتَرَ" }]];
      }
      return [[]];
    }
    if (sql.includes("FROM quranpedia_records")) return [[]];
    if (sql.includes("FROM quran_dictionary_edits")) return [edits];
    if (sql.startsWith("INSERT INTO quran_dictionary_edits")) {
      const [entry_path, field, content, user] = params;
      assert.equal(user, "admin");
      edits.push({ entry_path, field, content });
      return [{}];
    }
    if (sql.startsWith("UPDATE quran_dictionary_edits")) {
      const [content, , path, field, original] = params;
      const row = edits.find(e => e.entry_path === path && e.field === field && e.content === original);
      if (row) row.content = content;
      return [{ affectedRows: Number(!!row) }];
    }
    if (sql.includes("FROM quran_corpus_words"))
      return [
        [
          {
            id: 1, surah: 19,
            ayah: 4,
            word: 4,
            text: "وَهَنَ",
            simple: "وهن",
            lemma: "وَهَنَ",
            stem: "وَهَنَ",
            pos: "V",
            root: "و ه ن",
            grammar_stem: "V PERF 3MS",
            parts_of_speech: "وَهَنَ",
            meaning_en: "weakened",
          },
          {
            id: 2, surah: 11,
            ayah: 72,
            word: 2,
            text: "يَاوَيْلَتَى",
            simple: "ياويلتى",
            meaning_en: "woe to me",
          },
          {
            id: 3, surah: 74, ayah: 3, word: 2, text: "فَكَبِّرْ", simple: "فكبر",
            lemma: "كَبِّرْ", root: "ك ب ر", stem: "كَبِّرْ", pos: "V",
            grammar_stem: "V IMPV (II) 2MS", parts_of_speech: "فَ + كَبِّرْ",
            meaning_en: "magnify",
          },
        ],
      ];
    if (sql.includes("FROM toc"))
      return [[{ num: 19, title: "مريم", ayahs: 98 }]];
    if (sql.includes("FROM quran_dictionary_maani"))
      return [
        [
          {
            surah: 19,
            ayah: 4,
            phrase: "وهن العظم",
            meaning: "ضعف",
            lookup_words: ["وهن"],
          },
        ],
      ];
    assert.match(sql, /FROM quran_dictionary_entries/);
    if (sql.includes("AS headword")) return [index];
    batches.push(params);
    return [
      details
        .filter((d) => params.includes(d.word))
        .reverse()
        .map((detail) => ({ word: detail.word, detail })),
    ];
  });
  const { catalog, imported } = await dictionaryCatalog();
  assert.equal(imported.size, 2);
  const combined = await dictionaryDetails([...catalog.values()]);
  assert.deepEqual(
    combined.map((w) => w.arabic),
    ["الوَهْن هو الضعف", undefined, undefined, "تجاوز الحد"],
  );
  assert.equal(combined[1].gloss, "woe to me");
  assert.deepEqual(batches, [["وهن", "طغى"]]);
  const result = await dictionary("وَهَنَ", true);
  const entry = result.items[0];
  assert.equal(entry.headword, "وَهْنٍ");
  assert.equal("url" in entry, false);
  assert.ok("maani" in entry);
  assert.deepEqual(entry.maani?.[0].references, ["مريم ١٩:٤"]);
  const lookup = await lookupWord("وهن", "https://example.org", 0, 10);
  assert.equal(lookup.entry?.morphology, "وَهَنَ: فِعْلٌ مَاضٍ");
  assert.deepEqual(lookup.entry?.forms?.[0].morphology, ["وَهَنَ: فِعْلٌ مَاضٍ"]);
  assert.equal(lookup.entry?.arabic, details[0].arabic);
  assert.equal(lookup.entry?.occurrences[0].ref, "19:4:4");
  assert.equal(lookup.entry?.corpus?.[0].label, "مريم ١٩:٤");
  assert.equal(lookup.entry?.corpus_source?.name, "Quranic Arabic Corpus");
  const matches = await dictionaryResults("القوة");
  assert.equal(matches.words[0]?.word, "وهن");
  assert.equal((await dictionaryResults("فتر")).words[0]?.word, "وهن");
  assert.equal(glossaryReads, 1);
  assert.deepEqual(batches.at(-1), ["وهن", "طغى"]);
  const { saveDictionaryField } = await import("../server/features/quran/dictionary-edits.js");
  const path = dictionaryPath("كبّر");
  const verb = (await lookupWord("فكبر", "https://example.org", 0, 10)).entry!;
  assert.equal(verb.canonical_url, "https://example.org" + path);
  assert.equal(verb.word, "كبّر");
  assert.deepEqual(verb.counts, { forms: 1, occurrences: 1, surahs: 1, ayahs: 1 });
  assert.equal(verb.ayah_count, verb.counts?.ayahs);
  assert.equal(verb.root, "كبر");
  assert.equal(verb.headword, "كَبَّرَ");
  assert.equal(verb.gloss, "to magnify");
  assert.equal(verb.forms?.[0].headword, "فَكَبِّرْ");
  assert.equal(verb.occurrences[0].meaning_en, "magnify");
  for (const query of ["كبّر", "كَبَّرَ", "فكبر", "to magnify", "magnify"]) {
    assert.equal((await dictionary(query, false, true)).items[0].path, path);
    assert.equal((await dictionaryResults(query)).words[0].path, path);
  }
  const { item } = (await lookupDictionaryWord("كبّر"))!;
  await saveDictionaryField(item, [{ field: "gloss_en", original: "to magnify", value: "to glorify" }], "admin");
  const changed = (await lookupDictionaryWord("فكبر"))!.item;
  assert.equal(changed.gloss, "to glorify");
  assert.equal(changed.forms?.[0].gloss, "magnify");
  assert.equal((await dictionaryResults("to glorify")).words[0].path, path);
  assert.equal((await browseDictionary("ف", 0)).items[0].headword, "فَكَبِّرْ");
  const indexedGloss = async () => (await browseDictionary("و", 0)).items.find(item => item.word === "وهن")?.gloss;
  assert.equal(await indexedGloss(), "weakness");
  const save = async (field: string, original: string, value: string) => {
    const { item } = (await lookupDictionaryWord("وهن"))!;
    return saveDictionaryField(item, [{ field, original, value }], "admin");
  };
  await assert.rejects(save("root", "وهن", "غيره"), { status: 400 });
  await assert.rejects(save("وهن:context:0:attribution", "مريم ١٩:٤", "بديل"), { status: 400 });
  await assert.rejects(save("وهن:meaning:0", "نص قديم", "بديل"), { status: 409 });
  await save("وهن:linguistic:0", "ضعف القوة", "نقص الشدة");
  await save("وهن:linguistic:0", "نقص الشدة", "زوال الشدة");
  await save("وهن:context:0", "ضعف", "أصابه ضعف");
  await save("gloss_en", "weakness", "frailty");
  assert.equal(await indexedGloss(), "frailty");
  assert.equal((await dictionary("frailty", false, true)).items[0].gloss, "frailty");
  assert.equal((await dictionary("weakness", false, true)).items.length, 0);
  assert.equal((await dictionary("weakened", false, true)).items[0].gloss, "frailty");
  assert.equal((await dictionaryResults("القوة")).words.length, 0);
  assert.equal((await dictionaryResults("الشدة")).words[0].word, "وهن");
  const updated = (await lookupWord("وهن", "https://example.org", 0, 10)).entry!;
  assert.deepEqual(updated.linguistic, ["زوال الشدة"]);
  assert.deepEqual(updated.contexts, [{ phrase: "وهن العظم", text: "أصابه ضعف", attribution: "مريم ١٩:٤" }]);
  assert.equal(updated.gloss, "frailty");
  assert.deepEqual(details, originalDetails);
});

test("a missing verb citation form can keep its shadda without taking a noun's URL", async () => {
  const { createFamilies } = await import("../server/features/quran/dictionary-lemmas.js");
  const families = createFamilies();
  function add(word: string, lemma: string, root: string, grammar = "V PERF (II) 1P") {
    return families.add(word, {
      word: 1, surah: 2, ayah: 57, text: word, lemma, root,
      meaning_en: "", pos: grammar.split(" ")[0], grammar_stem: grammar,
      stem: lemma, parts_of_speech: lemma,
    });
  }
  const shaded = add("وظللنا", "ظَلَّلْ", "ظ ل ل");
  const canopy = add("ظلل", "ظُلَّة", "ظ ل ل", "N PL");
  add("ظلة", "ظُلَّة", "ظ ل ل", "N");
  const supported = add("وأيدناه", "أَيَّدَ", "ا ي د");
  const reflected = add("فتبسم", "تَبَسَّمَ", "ب س م", "V PERF (V)");
  const competing = add("يبين", "بَيَّنُ", "ب ي ن");
  add("بين", "بَيِّن", "ب ي ن", "ADJ");
  const incomplete = add("مكنا", "مَكَّ", "م ك ن");
  const magnified = add("فكبر", "كَبِّرْ", "ك ب ر", "V IMPV (II)");
  const loved = add("يحب", "أَحْبَبْ", "ح ب ب", "V IMPF (IV)");
  const pondered = add("يتدبرون", "يَتَدَبَّرُ", "د ب ر", "V IMPF (V)");
  add("يتدبرون", "دَبْر", "د ب ر", "N");
  const unmatched = add("فعّلنا", "فَعَّلْ", "ف ع ل");
  const taught = add("علم", "عَلَّمَ", "ع ل م");
  add("علام", "عَلَّٰم", "ع ل م", "N");
  families.finish();
  assert.equal(shaded.path, dictionaryPath("ظلّل"));
  assert.equal(shaded.primary, "وظللنا");
  assert.ok(validDictionaryEditId(dictionaryEditId(shaded.path)));
  assert.equal(families.markedFamily("ظَلَّلَ"), shaded);
  assert.equal(families.markedFamily("ظُلَل"), undefined);
  assert.equal(families.unmarkedVerb("ظلل"), undefined);
  assert.equal(families.unmarkedVerb("تدبر"), pondered);
  assert.equal(families.choose("يتدبرون", "تدبر"), pondered);
  assert.equal(families.choose("ظلل", "ظُلَل"), canopy);
  assert.equal(canopy.path, dictionaryPath("ظلة"));
  assert.equal(families.markedFamily("ايّد"), supported);
  assert.equal(supported.path, dictionaryPath("أيّد"));
  assert.equal(reflected.path, dictionaryPath("تبسّم"));
  assert.equal(competing.path, dictionaryPath("يبين"));
  assert.equal(families.markedFamily("بيّن"), undefined);
  assert.equal(families.markedFamily("بَيَّنَ"), competing);
  assert.deepEqual(families.verbMatches("بيّن"), [competing]);
  assert.equal(incomplete.path, dictionaryPath("مكّن"));
  assert.equal(magnified.primary, "فكبر");
  assert.deepEqual(magnified.heading, { word: "كبّر", headword: "كَبَّرَ", gloss: "to magnify" });
  assert.equal(magnified.path, dictionaryPath("كبّر"));
  assert.equal(families.markedFamily("كَبَّرَ"), magnified);
  assert.equal(families.markedFamily("احبّ"), loved);
  assert.equal(loved.heading?.headword, "أَحَبَّ");
  assert.equal(unmatched.heading, undefined);
  const { verbHeading } = await import("../server/features/quran/dictionary-verbs.js");
  assert.equal(verbHeading("كَبِّرْ", "ك ب ب"), undefined);
  assert.equal(families.markedFamily("علّم"), taught);
  assert.notEqual(families.markedFamily("عَلَّٰم"), taught);
});

test("corrections stay with their sense and form while dictionary responses refresh", async () => {
  const { applyDictionaryEdits, dictionaryFields } = await import("../server/features/quran/dictionary-edits.js");
  const { distinctForms } = await import("../server/features/quran/dictionary-lemmas.js");
  const word = "وهن";
  const path = dictionaryPath(word) + "/verb";
  const entry = { word, path, headword: "وَهَنَ", root: word, gloss: "weakened", arabic: "ضعف", refs: [] };
  const forms = distinctForms([entry, { ...entry, word: "وهنوا", arabic: "ضعفوا" }]);
  const field = "وهنوا:meaning:0";
  const edits = new Map([[path, new Map([[field, "فتروا"]])]]);
  const noun = applyDictionaryEdits({ ...entry, path: dictionaryPath(word) + "/noun", forms: structuredClone(forms) }, edits);
  const verb = applyDictionaryEdits({ ...entry, forms }, edits);
  assert.equal(dictionaryFields(noun)[field], "ضعفوا");
  assert.equal(dictionaryFields(verb)[field], "فتروا");
  assert.equal(verb.arabic, entry.arabic);
  assert.equal(dictionaryEditId(path), "وهن:verb");
  assert.ok(validDictionaryEditId(dictionaryEditId(dictionaryPath("إل ياسين"))));
  assert.equal(validDictionaryEditId("وهن:verb:other"), false);
  for (const url of [path, dictionaryPath("وهنوا"), "/quran/dictionary?letter=و"])
    assert.deepEqual(readerResponseTags("/reader" + url, {}), ["reader:dictionary"]);
  assert.ok(!readerResponseTags("/reader" + path + "/verses", {}).includes("reader:dictionary"));
});

test("istiʿādhah links use the existing sense without adding Quran occurrences", async () => {
  const { createFamilies } = await import("../server/features/quran/dictionary-lemmas.js");
  const families = createFamilies();
  const token = {
    id: 35573, surah: 16, ayah: 98, word: 6, simple: "من", text: "مِنَ",
    meaning_en: "from", lemma: "مِن", pos: "P", root: null,
    stem: "مِن", grammar_stem: "P", parts_of_speech: "مِن",
  };
  families.add("من", { ...token, id: 100, lemma: "مَن", pos: "REL" });
  const from = families.add("من", token);
  families.finish();
  const opening = { ...token, surah: 1, ayah: 0, word: 3, id: 3 };
  families.linkExisting(opening);
  assert.equal(families.byId.get(3), from);
  assert.ok(from.path.endsWith("/preposition"));
  assert.deepEqual(from.refs, ["16:98"]);
  assert.equal(from.forms.get("من")?.count, 1);
  assert.equal(from.occurrences.length, 1);
  assert.equal([...from.analyses.values()][0].count, 1);
  families.linkExisting({ ...opening, id: 4, pos: "REL" });
  assert.equal(families.byId.has(4), false);
});

test("canonical lemma groups keep separate senses, examples and stable paths", async () => {
  const { createFamilies, distinctForms } = await import(
    "../server/features/quran/dictionary-lemmas.js"
  );
  const families = createFamilies();
  const add = (
    word: string,
    lemma: string | null,
    pos: string,
    text: string,
    ayah: number,
  ) =>
    families.add(word, {
      lemma,
      pos,
      text,
      id: ayah,
      word: 1,
      surah: 1,
      ayah,
      meaning_en: word,
      root: null,
      stem: text,
      grammar_stem: pos,
      parts_of_speech: text,
    });
  const prefixed = add("بجهنم", "جَهَنَّم", "PN", "بِجَهَنَّمَ", 1);
  const bare = add("جهنم", "جَهَنَّم", "PN", "جَهَنَّمَ", 2);
  add("بجهنم", "جَهَنَّم", "PN", "بِجَهَنَّمَ", 3);
  const verb = add("وهن", "وَهَنَ", "V", "وَهَنَ", 4);
  const noun = add("وهن", "وَهْن", "N", "وَهْنٍ", 5);
  const missing = add("الم", null, "INL", "الم", 6);
  const missing2 = add("حم", null, "INL", "حم", 7);
  const particle = add("ما", "مَا", "NEG", "مَا", 8);
  const relative = add("ما", "مَا", "REL", "مَا", 9);
  families.finish();
  assert.equal(prefixed, bare);
  assert.equal(decodeURIComponent(bare.path), "/quran/dictionary/جهنم");
  assert.deepEqual(
    bare.occurrences.map((o) => o.ref),
    ["1:1:1", "1:2:1", "1:3:1"],
  );
  assert.deepEqual(
    [...bare.analyses.values()].map((a) => a.count),
    [2, 1],
  );
  assert.notEqual(missing, missing2);
  assert.notEqual(particle.path, relative.path);
  assert.equal(families.byId.get(8), particle);
  assert.equal(families.byId.get(9), relative);
  assert.equal(families.choose("وهن", "وَهَنَ"), verb);
  assert.equal(families.choose("وهن", "وهن", "noun"), noun);
  assert.equal(families.choose("وهن", "وهن", "verb"), verb);
  assert.equal(families.choose("وهن", "وهن", "other"), undefined);
  const base = {
    word: "جهنم",
    headword: "جهنم",
    root: "",
    refs: [],
    gloss: "Hell",
    arabic: "اسم للنار",
    contexts: ["نار"],
    scholars: [{ text: "قول", attribution: "أ" }],
  };
  const [, form] = distinctForms([
    base,
    {
      ...base,
      word: "بجهنم",
      contexts: ["نار", "بيان"],
      scholars: [{ text: "قول", attribution: "ب" }],
    },
  ]);
  assert.deepEqual(form.meaning, []);
  assert.deepEqual(
    form.context.map((q) => q.text),
    ["بيان"],
  );
  assert.equal(form.scholars[0].attribution, "ب");
});

test("prefixed nominal forms use a verified lemma without taking another reading's URL", async () => {
  const { createFamilies } = await import("../server/features/quran/dictionary-lemmas.js");
  const families = createFamilies();
  function add(word: string, lemma: string, pos = "N", meaning_en = "") {
    return families.add(word, {
      word: 1, surah: 2, ayah: 164, text: word, lemma, pos, root: null,
      meaning_en, grammar_stem: pos, stem: lemma, parts_of_speech: lemma,
    });
  }
  const adverb = add("ليلا", "لَيْل", "T", "night");
  const night = add("الليل", "لَيْل", "N", "of the night");
  add("ليلا", "لَيْل");
  add("والليل", "لَيْل");
  const prayer = add("الصلاة", "صَلَوٰة");
  add("الصلاة", "صَلَوٰة");
  add("صلاة", "صَلَوٰة");
  const proper = add("الله", "ٱللَّه", "PN");
  const lightning = add("البرق", "بَرْق");
  add("برق", "بَرِقَ", "V");
  const heat = add("الحر", "حَرّ");
  add("الحر", "حُرّ");
  families.finish();
  assert.deepEqual(night.heading, { word: "ليل", headword: "لَيْل", gloss: "night" });
  assert.equal(night.path, dictionaryPath("ليل"));
  assert.equal(adverb.path, dictionaryPath("ليل") + "/time-adverb");
  assert.deepEqual(families.readings("لَيْل"), [night, adverb]);
  assert.equal(families.choose(night.primary, "ليل", "time-adverb"), adverb);
  assert.equal(families.choose("ليلا", "ليلا", "time-adverb"), adverb);
  assert.equal(families.choose("والليل", "والليل"), night);
  assert.equal(prayer.path, dictionaryPath("صلاة"));
  assert.deepEqual(families.readings("صَلَوٰة"), [prayer]);
  assert.equal(proper.path, dictionaryPath("الله"));
  assert.equal(lightning.path, dictionaryPath("البرق"));
  assert.equal(heat.primary, "الحر");
  assert.equal(families.readings("حر"), undefined);
});
