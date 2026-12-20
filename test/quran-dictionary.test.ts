import {
  contextMeaning,
  dictionaryTextParts,
  dictionaryCommentary,
} from "../shared/dictionary-commentary.js";
import {
  dictionaryVerseBody,
  verseHighlights,
} from "../shared/dictionary-verse.js";
import { dictionaryReferences } from "../server/features/quran/dictionary-references.js";
import { alignDictionaryVerse } from "../shared/dictionary-alignment.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  createDictionaryIndex,
  rankDictionary,
} from "../server/features/quran/dictionary.js";
import {
  corpusAliases,
  corpusKey,
  dictionaryResource,
  dictionaryInitial,
  dictionaryKey,
  dictionaryPath,
} from "../shared/dictionary-key.js";

test("Quran dictionary preserves hamza and normalizes Quran marks", () => {
  assert.equal(dictionaryKey(" ٱلرَّحِيمِ۞ "), "الرحيم");
  assert.equal(dictionaryKey("يُؤْمِنُونَ"), "يؤمنون");
  assert.notEqual(dictionaryKey("أَنْ"), dictionaryKey("إِنْ"));
});
test("dictionary entries use a single encoded path segment", () => {
  assert.equal(
    decodeURIComponent(dictionaryPath("الرحيم")),
    "/quran/dictionary/الرحيم",
  );
  assert.equal(dictionaryPath("a/b?c"), "/quran/dictionary/a%2Fb%3Fc");
});
test("the Arabic index lists hamzah and maddah before plain alif and alif waṣl", () => {
  for (const form of ["ء", "أ", "إ", "آ", "آ".normalize("NFD")])
    assert.equal(dictionaryInitial(form), "ء");
  for (const form of ["ا", "ٱ"]) assert.equal(dictionaryInitial(form), "ا");
  const words = ["يوم", "برتقال", "إلى", "أكل", "آدم", "بيت", "اسم", "باب"];
  const rows = words.map((word) => ({
    word,
    headword: word,
    gloss: "meaning",
  }));
  const browse = createDictionaryIndex(rows);
  const all = browse("ء", 0).items;
  assert.deepEqual(
    all.flatMap((r) => r.initial ?? []),
    ["ء", "ا", "ب", "ي"],
  );
  assert.deepEqual(
    new Set(all.slice(0, 3).map((r) => r.word)),
    new Set(["أكل", "إلى", "آدم"]),
  );
  assert.equal(browse("ا", 0).items[0].word, "اسم");
  assert.deepEqual(new Set(all.map((r) => r.word)), new Set(words));
  const fromBa = browse("ب", 0);
  assert.deepEqual(
    fromBa.items.map((r) => r.word),
    ["باب", "برتقال", "بيت", "يوم"],
  );
  assert.equal(fromBa.nextOffset, null);
  assert.equal(browse("ي", 0).items[0].gloss, "meaning");
});
test("index pages resume inside a letter without repeating a heading or a word", () => {
  const rows = Array.from({ length: 75 }, (_, i) => ({
    word: "با" + i,
    headword: "بَا" + i,
    gloss: String(i),
  }));
  const browse = createDictionaryIndex(rows);
  const first = browse("ب", 0);
  assert.equal(first.nextOffset, 60);
  const rest = browse("ب", first.nextOffset!);
  assert.equal(rest.nextOffset, null);
  assert.equal(rest.items[0].initial, undefined);
  const all = [...first.items, ...rest.items];
  assert.equal(all.length, rows.length);
  assert.deepEqual(
    new Set(all.map((r) => r.word)),
    new Set(rows.map((r) => r.word)),
  );
});
test("landing search includes infixed spellings after exact and prefix results", () => {
  const words = ["الصراط", "صراطك", "صراط", "كتب"].map((word) => ({
    word,
    gloss: "",
    root: "",
  }));
  assert.deepEqual(
    rankDictionary(words, "صراط", words[2], true).map((r) => r.word),
    ["صراط", "صراطك", "الصراط"],
  );
  assert.deepEqual(
    rankDictionary(words, "راط", undefined, true).map((r) => r.word),
    ["الصراط", "صراطك", "صراط"],
  );
});
test("positional spellings take precedence over ambiguous consonants", () => {
  const forms = [
    { text: "ءَايَٰتِكَ", simple: "آياتك" },
    { text: "ءَايَتُكَ", simple: "آيتك" },
  ];
  const aliases = corpusAliases(forms);
  assert.deepEqual(
    forms.map((t) => corpusKey(t, aliases)),
    ["آياتك", "آيتك"],
  );
  assert.equal(corpusKey({ text: forms[0].text }, aliases), "آياتك");
  assert.equal(corpusKey({ text: forms[1].text }, aliases), "آيتك");
  const ambiguous = dictionaryKey(forms[0].text);
  assert.equal(corpusKey({ text: ambiguous }, aliases), ambiguous);
});
test("joined vocatives preserve the positions of both occurrences of بأسمائهم", () => {
  const tokens = [
    "قَالَ",
    "يَٰٓـَٔادَمُ",
    "أَنۢبِئْهُم",
    "بِأَسْمَآئِهِمْۖ",
    "فَلَمَّآ",
    "أَنۢبَأَهُم",
    "بِأَسْمَآئِهِمْ",
  ];
  const { keys, parts } = alignDictionaryVerse(
    "2:33",
    tokens.map((text) => ({ text })),
    "قال يا آدم أنبئهم بأسمائهم فلما أنبأهم بأسمائهم",
  );
  assert.deepEqual(keys, [
    "قال",
    "يا آدم",
    "أنبئهم",
    "بأسمائهم",
    "فلما",
    "أنبأهم",
    "بأسمائهم",
  ]);
  assert.deepEqual(
    keys.flatMap((word) => word.split(" ")),
    parts,
  );
});
test("joined and multi-word readings preserve one key per position", () => {
  for (const [ref, text, phrase] of [
    ["3:66", "هَٰٓأَنتُمْ", "ها أنتم"],
    ["11:44", "وَيَٰسَمَآءُ", "ويا سماء"],
    ["13:37", "مَا جَآءَكَ", "ما جاءك"],
    ["20:94", "يَبْنَؤُمَّ", "يا ابن أم"],
    ["37:130", "إِلْ يَاسِينَ", "إل ياسين"],
    ["38:26", "يَٰدَاوُۥدُ", "يا داوود"],
    ["72:16", "وَأَلَّوِ", "وأن لو"],
  ])
    assert.deepEqual(alignDictionaryVerse(ref, [{ text }], phrase).keys, [
      phrase,
    ]);
  assert.deepEqual(
    alignDictionaryVerse(
      "4:1",
      [{ text: "يَٰٓأَيُّهَا" }],
      "بسم الله الرحمن الرحيم يا أيها",
    ).keys,
    ["يا أيها"],
  );
});
test("unexplained splits never shift a partial verse onto unrelated keys", () => {
  const tokens = [{ text: "يَٰمُوسَى" }, { text: "ٱدْعُ" }];
  assert.equal(
    alignDictionaryVerse("7:134", tokens, "يا موسى ادع لنا").keys,
    undefined,
  );
  assert.equal(
    alignDictionaryVerse("7:134", tokens, "يا آدم ادع").keys,
    undefined,
  );
  assert.equal(alignDictionaryVerse("7:134", tokens, "موسى").keys, undefined);
});
test("vocalized Quran words resolve before a different stripped headword", () => {
  const tokens = [
    { text: "مَٰلِكِ", simple: "مالك" },
    { text: "مَلِكِ", simple: "ملك" },
    { text: "أَبْصَٰرِهِمْ", simple: "أبصارهم" },
  ];
  const { resolve } = corpusAliases(tokens);
  const words = new Map(tokens.map(({ simple }) => [simple, simple]));
  assert.equal(resolve(words, " مَٰلِكِ "), "مالك");
  assert.equal(resolve(words, "مَلِكِ"), "ملك");
  assert.equal(resolve(words, "ملك"), "ملك");
  assert.equal(resolve(words, "مالك"), "مالك");
  assert.equal(resolve(words, "أَبْصَٰرِهِمْ".normalize("NFD")), "أبصارهم");
  assert.equal(resolve(words, "أبصرهم"), "أبصارهم");
});
test("a shared vocalized spelling never picks an alias by corpus order", () => {
  const text = "تَدْعُوا۟";
  const tokens = ["تدعوا", "تدعو", "تدعو"].map((simple) => ({ text, simple }));
  const words = new Map(tokens.map(({ simple }) => [simple, simple]));
  for (const rows of [tokens, tokens.toReversed()]) {
    const aliases = corpusAliases(rows);
    const { resolve } = aliases;
    assert.equal(corpusKey({ text }, aliases), "تدعوا");
    assert.equal(corpusKey({ text, simple: "تدعو" }, aliases), "تدعو");
    assert.equal(resolve(words, text), "تدعوا");
    assert.equal(resolve(words, "تدعو"), "تدعو");
    assert.equal(resolve(new Map([["تدعو", 1]]), text), undefined);
  }
});
test("English search finds an alternate corpus gloss", () => {
  const word = {
    word: "سبيل",
    gloss: "path",
    glosses: ["a way", "road"],
    root: "سبل",
  };
  assert.deepEqual(rankDictionary([word], "road", undefined, false), [word]);
  assert.deepEqual(rankDictionary([word], "way", undefined, true), [word]);
});
test("dictionary refresh only covers affected resources", () => {
  for (const path of [
    "/catalog/tafsir",
    "/reader/quran/dictionary/طغى",
    "/reader/quran/ayah-study/1/2/words",
    "/reader/quran/study-words/1/0/7",
    "/reader/quran/corpus-chapter/1",
  ])
    assert(dictionaryResource(path));
  for (const path of [
    "/catalog/hadith",
    "/reader/quran/ayah-study/1/2/similar",
  ])
    assert(!dictionaryResource(path));
});

test("sample ayat strip only the extra surah opening", () => {
  const opening = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
  assert.equal(dictionaryVerseBody("1:1", opening), opening);
  assert.equal(dictionaryVerseBody("2:1", opening + " الٓمٓ"), "الٓمٓ");
  assert.equal(
    dictionaryVerseBody(
      "95:1",
      "بِّسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ وَٱلتِّينِ وَٱلزَّيْتُونِ",
    ),
    "وَٱلتِّينِ وَٱلزَّيْتُونِ",
  );
  assert.equal(
    dictionaryVerseBody("27:30", opening + " test"),
    opening + " test",
  );
});
test("sample highlights follow joined and split words across scripts", () => {
  assert.deepEqual(
    verseHighlights("37:130", "body_indopak", [false, false, true, true]),
    [false, false, true],
  );
  assert.deepEqual(verseHighlights("72:16", "body_warsh", [true, false]), [
    true,
    true,
    false,
  ]);
  assert.deepEqual(
    verseHighlights("15:7", "body_warsh", [false, true, false]),
    [true, false],
  );
  assert.deepEqual(verseHighlights("1:6", "body", [false, true, false]), [
    false,
    true,
    false,
  ]);
});

test("scholarly views and benefits are separate from Quran commentary", () => {
  const scholars = [{ text: "قول", attribution: "مصدر" }];
  const blocks = dictionaryCommentary({
    commentary: ["في اللغةمعنى", "من أقوال أهل العلمقولمصدر", "فائدة — نص"],
    scholars,
  });
  assert.deepEqual(blocks, {
    commentary: [],
    linguistic: ["معنى"],
    quranic: [],
    contexts: [],
    scholars,
    benefits: ["نص"],
  });
});
test("legacy entries retain text and omit empty commentary sections", () => {
  assert.deepEqual(
    dictionaryCommentary({ commentary: ["من أقوال أهل العلمقول", "فائدة:  "] }),
    {
      commentary: [],
      linguistic: [],
      quranic: [],
      contexts: [],
      scholars: [{ text: "قول" }],
      benefits: [],
    },
  );
  assert.deepEqual(dictionaryCommentary({}), {
    commentary: [],
    linguistic: [],
    quranic: [],
    contexts: [],
    scholars: [],
    benefits: [],
  });
});

test("context bullets separate only trailing verse references and counts", () => {
  assert.deepEqual(contextMeaning("الطريق (المستقيم) (طه: 135) في 5 مواضع"), {
    text: "الطريق (المستقيم)",
    attribution: "(طه: 135) في 5 مواضع",
  });
  assert.deepEqual(contextMeaning("الطريق (الفاتحة: 6)"), {
    text: "الطريق",
    attribution: "(الفاتحة: 6)",
  });
  assert.deepEqual(contextMeaning("الطريق (المستقيم)"), {
    text: "الطريق (المستقيم)",
  });
});

test("Maʿānī follow existing contexts and keep all references without duplicating Quranic Meaning", () => {
  const result = dictionaryCommentary({
    contexts: ["قديم"],
    maani: [
      {
        phrase: "لفظ",
        meaning: "شرح",
        references: ["البقرة ٢:٢٥٥", "آل عمران ٣:١"],
      },
    ],
    commentary: ["في القرآن الكريممعنى", "بيان"],
  });
  assert.deepEqual(result.quranic, ["معنى"]);
  assert.deepEqual(result.commentary, ["بيان"]);
  assert.deepEqual(result.contexts, [
    { text: "قديم" },
    { phrase: "لفظ", text: "شرح", attribution: "البقرة ٢:٢٥٥، آل عمران ٣:١" },
  ]);
  assert.deepEqual(
    dictionaryTextParts(result.contexts[1].attribution!)
      .map((t) => t.ref)
      .filter(Boolean),
    ["2:255", "3:1"],
  );
});
test("dictionary imports validate and normalize references without changing book citations", () => {
  const r = dictionaryReferences([
    { num: 2, title: "الْبَقَرَة", ayahs: 286 },
    { num: 3, title: "آل عمران", ayahs: 200 },
    { num: 8, title: "الأنفال", ayahs: 75 },
    { num: 15, title: "الحجر", ayahs: 99 },
  ]);
  assert.equal(
    r.normalize("﴿فأخذتهم الصيحة﴾ [الحج: 83]"),
    "﴿فأخذتهم الصيحة﴾ [الحجر ١٥:٨٣]",
  );
  const text =
    "(البقرة: 255) [آل عمران/ 8] (البقرة 40، 47) [البقرة: 300] ج1 ص24";
  const normalized =
    "(البقرة ٢:٢٥٥) [آل عمران ٣:٨] (البقرة ٢:٤٠، البقرة ٢:٤٧) [البقرة: 300] ج1 ص24";
  assert.equal(r.normalize(text), normalized);
  assert.equal(r.normalize(normalized), normalized);
  assert.equal(
    r.normalize("فلا تولوهم الأدبار {[الأنفال: 150]"),
    "فلا تولوهم الأدبار {[الأنفال ٨:١٥]",
  );
  assert.equal(r.normalize("[الأنفال: 150]"), "[الأنفال: 150]");
  assert.deepEqual(contextMeaning("شرح (البقرة ٢:٢٥٥)"), {
    text: "شرح",
    attribution: "(البقرة ٢:٢٥٥)",
  });
});

test("named prose, compact lists and reversed brackets keep correct ayah destinations", () => {
  const r = dictionaryReferences([
    { num: 2, title: "البقرة", ayahs: 286 },
    { num: 4, title: "النساء", ayahs: 176 },
  ]);
  for (const [text, want] of [
    ["سورة النساء (الآية 92)", "سورة النساء ٤:٩٢"],
    ["في البقرة (48) و(123)", "في البقرة ٢:٤٨ والبقرة ٢:١٢٣"],
    ["] البقرة:217 [", "[البقرة ٢:٢١٧]"],
    ["البقرة (1، 2)", "البقرة ٢:١، البقرة ٢:٢"],
    ["(25) ج1 ص5", "(25) ج1 ص5"],
  ]) {
    assert.equal(r.normalize(text), want);
    assert.equal(r.normalize(want), want);
  }
});

test("fused vocatives use dictionary headwords without confusing يقوم and ياقوم", () => {
  const t = { text: "يَٰقَوْمِ", simple: "يا قوم" };
  const aliases = corpusAliases([t]);
  const words = new Map([
    ["ياقوم", 1],
    ["يقوم", 2],
  ]);
  assert.equal(corpusKey(t, aliases), "ياقوم");
  assert.equal(aliases.resolve(words, t.text), 1);
  assert.equal(aliases.resolve(words, t.simple), 1);
  assert.equal(aliases.resolve(words, "يقوم"), 2);
});

test("three joined ما records resolve to the verb without splitting other dictionary entries", () => {
  for (const word of ["تبين", "سمعه", "جاءك"]) {
    const joined = "ما " + word;
    const token = { text: "مَا " + word, simple: joined };
    for (const simple of [joined, word]) {
      const aliases = corpusAliases([{ ...token, simple }]);
      assert.equal(corpusKey(token, aliases), word);
      assert.equal(aliases.resolve(new Map([[word, 1]]), joined), 1);
      assert.equal(dictionaryPath(joined), dictionaryPath(word));
    }
  }
  assert.equal(
    corpusKey({ text: "إِلْ يَاسِينَ", simple: "إل ياسين" }, corpusAliases([])),
    "إل ياسين",
  );
});
