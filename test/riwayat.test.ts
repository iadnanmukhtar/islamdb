import { numberedWords } from "../shared/riwayah-numbering.js";
import test from "node:test";
import { strict as assert } from "node:assert";
import { riwayat, scriptsFor, pageEdition, textEditions } from "../shared/riwayat.js";
import { readingRule, readingExplanation, reviewedChanges, importedChanges, uthmaniToken } from "../shared/riwayah-words.js";
import { pageConcordance } from "../server/features/quran/qiraat-index.js";

test("Only 20 transmissions, including the default and 19 edition references", () => {
  assert.equal(riwayat.length, 20);
  assert.equal(new Set(riwayat.map(r => r[1])).size, 20);
  assert.equal(new Set(riwayat.map(r => r[4]).filter(Boolean)).size, 19);
  for (const [,id] of riwayat) {
    assert.equal(scriptsFor(id).includes("warsh"), id === "warsh");
    assert.equal(scriptsFor(id).includes("indo-pak"), id === "hafs");
    assert.ok(scriptsFor(id).includes("uthmani"));
    if (id !== "hafs") assert.equal(reviewedChanges(id, 2, new Map()), undefined);
  }
});

test("Quoted forms find dagger alifs and retain ambiguity without assigning readings", () => {
  const find = pageConcordance([
    {ref:"1:4:1",text:"مَٰلِكِ"}, {ref:"1:7:4",text:"عَلَيْهِمْ"}, {ref:"1:7:7",text:"عَلَيْهِمْ"},
  ]);
  assert.deepEqual(find("٤ - (مَالِكِ)")[0].hits, [["1:4:1"]]);
  assert.equal(find("٥ - (مَالِكِ)")[0].match, "unmatched");
  assert.deepEqual(find("(عليهم)")[0].hits, [["1:7:4"],["1:7:7"]]);
  assert.equal(find("(عليهم)")[0].match, "multiple");
});

test("Imported pages require the right reading, page and every original word", () => {
  const words = new Map([["2:6:5","عَلَيْهِمْ"],["2:6:6","x"]]);
  const data = {reading:"qunbul", page:3, words:{"2:6:5":["عَلَيْهِمْ","عَلَيْهِمُۥ"],"2:6:6":["x"]}} as const;
  const sheet = JSON.parse(JSON.stringify(data));
  assert.equal(importedChanges("qunbul",3,words,sheet)?.["2:6:5"].text,"عَلَيْهِمُۥ");
  assert.equal(importedChanges("warsh",3,words,sheet),undefined);
  assert.equal(importedChanges("qunbul",4,words,sheet),undefined);
  words.set("2:6:6","different");
  assert.equal(importedChanges("qunbul",3,words,sheet),undefined);
  words.delete("2:6:6");
  assert.equal(importedChanges("qunbul",3,words,sheet),undefined);
});

test("All 19 non-default readings have separate editions for every imported page", () => {
  for (const [,slug] of riwayat) {
    if (slug === "hafs") continue;
    for (let page=3;page<=604;page++) {
      const id = pageEdition(slug,page);
      assert.ok(id);
      assert.equal(id >= 200, !textEditions[slug] && page>=22 && page<=581);
    }
    for (const page of [0,1,2,605,NaN]) assert.equal(pageEdition(slug,page),undefined);
  }
});

test("Joined ma anchors retain the lookup text without duplicating the preceding word", () => {
  for (const [ref,word] of [["2:181:5","سَمِعَهُۥ"],["8:6:6","تَبَيَّنَ"],["13:37:10","جَآءَكَ"]]) {
    const anchor = "مَا " + word;
    assert.equal(uthmaniToken(ref,anchor),word);
    assert.equal(uthmaniToken(ref,word),word);
    const changes = importedChanges("qalun",254,new Map([[ref,anchor]]),
      {reading:"qalun",page:254,words:{[ref]:[anchor,word]}});
    assert.deepEqual(changes,{});
  }
  assert.equal(uthmaniToken("37:130:3","إِلْ يَاسِينَ"),"إِلْ يَاسِينَ");
});

test("Formatting alone is not highlighted, but an explicit pronunciation rule survives",()=>{
  const words = new Map([["a","ٱلسَّيِّئُ"],["b","يَسْتَهْزِئُ"],["c","قِيلَ"]]);
  const changes = importedChanges("hisham",3,words,{reading:"hisham",page:3,words:{
    a:["ٱلسَّيِّئُ","ٱلسَّيِّئُ"], b:["يَسْتَهْزِئُ","يَسْتَهْزِيـُٔ"], c:["قِيلَ","قِيلَ","إشمام"]
  }});
  assert.deepEqual(Object.keys(changes!),["c"]);
  assert.match(readingExplanation("Hishām","قِيلَ",changes!.c)!,/إشمام.*Same written form/);
  assert.match(readingExplanation("Hishām","فَعَدَلَكَ",{text:"فَعَدَّلَكَ",layer:"variant"})!,/Additional shaddah/);
  assert.match(readingExplanation("Qunbul","مَآ",{text:"مَا",layer:"variant"})!,/Without the madd sign/);
  assert.match(readingExplanation("Qunbul","لَهُ",{text:"لَهُۥ",layer:"variant"})!,/Additional small wāw/);
  assert.match(readingExplanation("Qunbul","يَٰٓأَيُّهَا",{text:"يَٰأَيُّهَا",layer:"variant"})!,/Without the madd sign/);
});

test("Mushaf numbering preserves canonical targets across splits, joins and page loads", () => {
  const ending = (surah: number, ayah: number) => ({ surah, ayah, word: 0, is_ayah_marker: 1 });
  const imported = {makki:"2:1", nafi:"1:1 1:7:4"};
  const first = [ending(2, 1), ending(2, 2)];
  assert.equal(numberedWords(first, "hafs"), first);
  assert.deepEqual(numberedWords(first, "qunbul", imported), [{ ...first[1], displayAyah: 1 }]);
  assert.equal(numberedWords([ending(2, 6)], "qunbul", imported)[0].displayAyah, 5);

  const split = { surah: 1, ayah: 7, word: 4, is_ayah_marker: 0 };
  const page = [split, ending(1, 7)];
  const result = numberedWords(page, "qalun", imported);
  assert.equal(result[0], split);
  assert.deepEqual(result[1], { ...split, is_ayah_marker: 1, displayAyah: 6 });
  assert.equal(result[2], page[1]);
  assert.equal(split.is_ayah_marker, 0);

  const markers = [ending(84, 7), ending(84, 10)];
  assert.equal(numberedWords(markers, "ruways").length, 0);
  assert.equal(numberedWords(markers, "rawh").length, 2);
});

test("Uthmani highlights ignore article and tanwin placement without losing recitation marks", () => {
  const pairs: Record<string, [string, string]> = {
    article: ["بِٱلْغَيْبِ", "بِالْغَيْبِ"],
    imperative: ["ٱدْخُلُوا۟", "ࡸَدْخُلُواْ"],
    prefixed: ["وَٱشْرَبُوا۟", "وَاشْرَبُواْ"],
    divine: ["بِٱللَّهِ", "بِاللَّهِ"],
    naql: ["أَعُوذُ", "ٱعُوذُ"],
    alif: ["هَٰرُوتَ", "هَارُوتَ"],
    maqsurah: ["هُدࣰى", "هُدىࣰ"],
    short: ["مَٰلِكِ", "مَلِكِ"],
    doubled: ["شَرًّا", "شَرّاً"],
    tanwin: ["مَرَضࣰاۖ", "مَرَضاࣰۖ"],
    initial: ["صِرَٰطࣲ", "صِۜرَٰطࣲ"],
    medial: ["ٱلصِّرَٰطَ", "ٱلصِّۜرَٰطَ"],
    madd: ["قَالُوٓا۟", "قَالُوا۟"],
  };
  const base = new Map(Object.entries(pairs).map(([ref, pair]) => [ref, pair[0]]));
  const result = importedChanges("qunbul", 22, base, {reading:"qunbul", page:22, words:pairs})!;
  assert.deepEqual(Object.keys(result), ["naql", "short", "initial", "medial", "madd"]);
  assert.equal(result.initial.layer, "initial");
  assert.equal(result.medial.layer, "medial");
});

test("sakt distinguishes the two Hamzah transmissions and preserves other marks", () => {
  const words = new Map([
    ["2:6:5","عَلَيْهُمْ"], ["2:178:13","وَٱلْأُنثَىٰ"],
    ["2:229:15","شَيْـًٔا"], ["2:229:16","إِلَّآ"],
  ]);
  for (const reading of ["khalaf-hamzah","khallad"] as const) {
    const khalaf = reading === "khalaf-hamzah";
    const changes = importedChanges(reading,3,words,{reading,page:3,words:{
      "2:6:5":khalaf ? ["عَلَيْهُمْ","عَلَيْهُمْ","السكت"] : ["عَلَيْهُمْ"],
      "2:178:13":["وَٱلْأُنثَىٰ","وَٱلْأُنثٜىٰ","الإمالة"],
      "2:229:15":["شَيْـًٔا","شَيْـًٔا","السكت"], "2:229:16":["إِلَّآ"],
    }})!;
    assert.equal(changes["2:6:5"]?.text,khalaf ? "عَلَيْهُمْ\u034fۜ" : undefined);
    assert.equal(changes["2:178:13"].text,"وَٱلْ\u034fۜأُنثٜىٰ");
    assert.equal(changes["2:178:13"].rule,"الإمالة · السكت");
    assert.equal(changes["2:229:15"].text,khalaf ? "شَيْ\u034fۜـًٔ\u034fۜا" : "شَيْ\u034fۜـًٔا");
  }
});

test("Rule translations retain distinct Arabic notes and distinguish comparisons", () => {
  const rule = "أدغم الدال في الجيم. · قرؤوا بكسر الباء. · قرؤوا بكسر الباء.";
  const result = readingRule("Test", "قِيلَ", {text:"قِيلَ", layer:"variant", rule})!;
  assert.deepEqual(result.lines.map(line => line.en), ["Merge dāl into jīm", "Read bāʾ with kasrah"]);
  assert.equal(result.fallback, undefined);
  const complex = "قرأ بإدغام النونين، مع المد المشبع، وإثبات الياء في الحالين.";
  const unknown = readingRule("Test", "قِيلَ", {text:"قِيلَ", layer:"variant", rule:complex})!;
  assert.deepEqual(unknown.lines, [{ ar: complex, en: undefined }]);
  assert.equal(unknown.fallback, "Same written form as Ḥafṣ");
  assert.equal(readingRule("Ḥafṣ", "قِيلَ"), undefined);
});
