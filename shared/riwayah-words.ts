import type { Riwayah } from "./riwayat.js";

type Change = { text: string; layer: "mim" | "end" | "ha" | "medial" | "initial" | "variant" | "pause" | "stacked" | "silah" | "assimilation" | "lam"; rule?: string };
export type AyahDifference = { ref: string; base: string; change: Change };
type Changes = Record<string, Change>;
const anchors: Record<string, string> = {
  "1:3:2": "ٱلرَّحِيمِ", "1:4:1": "مَٰلِكِ", "1:6:2": "ٱلصِّرَٰطَ",
  "1:7:1": "صِرَٰطَ", "1:7:4": "عَلَيْهِمْ", "1:7:7": "عَلَيْهِمْ",
};

function siratLayer(text: string) {
  return text.startsWith("ص") ? "initial" : "medial";
}

// Islamweb opening leaves, indexed by the site's existing word references.
// Page 1 farsh 1–3 and usul 5–6. Follow the displayed face where optional.
// Absence of a reviewed page must never imply agreement with Hafs.
export function reviewedChanges(reading: Riwayah, page: number, words: Map<string, string>): Changes | undefined {
  if (reading === "hafs") return {};
  if (page === 2) return baqarahOpening(reading, words);
  if (page !== 1 || words.size !== 29 || Object.entries(anchors).some(([ref, text]) => words.get(ref) !== text))
    return;
  const changes: Changes = {};
  if (["qalun","warsh","bazzi","qunbul","duri-abu-amr","susi","hisham","ibn-dhakwan",
       "khalaf-hamzah","khallad","ibn-wardan","ibn-jammaz"].includes(reading))
    changes["1:4:1"] = { text: "مَلِكِ", layer: "mim", rule: "حذف الألف" };
  if (reading === "susi") {
    const rule = "إدغام الميم في الميم عند الوصل";
    changes["1:3:2"] = { text: "ٱلرَّحِيم", layer: "end", rule };
    changes["1:4:1"] = { text: "مَّلِكِ", layer: "mim", rule };
  }
  for (const ref of ["1:6:2", "1:7:1"]) {
    const layer = siratLayer(anchors[ref]);
    const text = anchors[ref];
    if (reading === "qunbul" || reading === "ruways")
      changes[ref] = { text: text.replace("ِ", "ِۜ"), layer, rule: "بالسين" };
    if (reading === "khalaf-hamzah" || (reading === "khallad" && layer === "medial"))
      changes[ref] = { text, layer, rule: "إشمام الصاد زايًا" };
  }
  for (const ref of ["1:7:4", "1:7:7"]) {
    if (["bazzi","qunbul","ibn-wardan","ibn-jammaz"].includes(reading))
      changes[ref] = { text: "عَلَيْهِمُۥ", layer: "mim", rule: "صلة ميم الجمع عند الوصل" };
    if (["khalaf-hamzah","khallad","ruways","rawh"].includes(reading))
      changes[ref] = { text: "عَلَيْهُمْ", layer: "ha", rule: "ضم الهاء" };
  }
  return changes;
}

// Islamweb page 2 and page notes 2:1–5, using the site's numbering.
// Keep the continuous reading separate from pause-only alternatives.
function baqarahOpening(id: Riwayah, words: Map<string,string>): Changes | undefined {
  const base: Record<string,string> = {
    "2:1:1":"الٓمٓ", "2:2:5":"فِيهِۛ", "2:2:6":"هُدࣰى",
    "2:3:2":"يُؤْمِنُونَ", "2:3:5":"ٱلصَّلَوٰةَ", "2:3:7":"رَزَقْنَٰهُمْ",
    "2:4:2":"يُؤْمِنُونَ", "2:4:10":"وَبِٱلْـَٔاخِرَةِ", "2:4:11":"هُمْ", "2:5:5":"رَّبِّهِمْۖ",
  };
  if (words.size !== 36 || Object.entries(base).some(([ref, text]) => words.get(ref) !== text)) return;
  const changes: Changes = {};
  const kathir = id === "bazzi" || id === "qunbul";
  const jafar = id === "ibn-wardan" || id === "ibn-jammaz";
  if (jafar) changes["2:1:1"] = { text: initialPauses(base["2:1:1"]), layer:"pause", rule:"السكت على كل حرف" };
  if (kathir) changes["2:2:5"] = { text:"فِيهِۦۛ", layer:"silah", rule:"صلة هاء الضمير" };
  if (kathir || jafar) {
    for (const ref of ["2:3:7","2:4:11","2:5:5"])
      changes[ref] = { text:base[ref].replace("مْ","مُۥ"), layer:"silah", rule:"صلة ميم الجمع" };
  }
  if (id === "susi") {
    const rule = "إدغام الهاء في الهاء عند الوصل";
    changes["2:2:5"] = {text:"فِيهۛ",layer:"assimilation",rule};
    changes["2:2:6"] = {text:"هُّدࣰى",layer:"assimilation",rule};
  }
  if (id === "warsh" || id === "susi" || jafar) {
    for (const ref of ["2:3:2","2:4:2"])
      changes[ref] = {text:"يُومِنُونَ", layer:"variant", rule:"إبدال الهمزة واوًا"};
  }
  if (id === "warsh") {
    changes["2:3:5"] = {text:base["2:3:5"], layer:"lam",rule:"تغليظ اللام"};
    changes["2:4:10"] = {text:"وَبِٱلَاخِرَةِ",layer:"lam",rule:"النقل وترقيق الراء"};
  }
  if (id === "khallad" || id === "khalaf-hamzah")
    changes["2:4:10"] = {text:hamzahPauses(id, "2:4:10", base["2:4:10"], true, ""),layer:"pause",rule:"السكت"};
  return changes;
}

// These corpus entries repeat the preceding independent مَا. Keep the
// original anchor for lookup but never display or copy the prefix twice.
export function uthmaniToken(ref: string, text: string) {
  if (ref === "2:181:5" || ref === "8:6:6" || ref === "13:37:10")
    return text.replace(/^مَا /u,"");
  return text;
}

export type ImportedPage = {
  reading: Riwayah;
  page: number;
  words: Record<string,[string,string?,string?]> | null;
};

// Compare canonical Arabic after removing the stretching carrier. Keep the
// source spelling for display and copy when the actual reading differs.
function comparable(text: string) {
  return text.replace(/ـ/g, "")
    // A different carrier for the same tanwīn or the article's waṣlah is
    // typography. Preserve actual vowel, madd and assimilation differences.
    .replace(/([اى])([ًࣰ]|َۢ)(?=[ۖ-ۛ۩]*$)/gu, "$2$1")
    .normalize("NFC").replace(/آ/gu, "آ")
    .replace(/^((?:[وف]َ)?(?:بِ|كَ)?)اَ?ل(?=[َُِّْ])/u, "$1ٱل");
}

// Compare spelling conventions only against the corresponding Ḥafṣ
// carrier. An omitted hamzah (naql), actual vowel, or indexed rule survives.
function sameSpelling(base: string, selected: string) {
  const original = comparable(base);
  let other = comparable(selected);
  if (original === other) return true;
  if (original.includes("ٱ"))
    other = other.replace(/^((?:[وف]َ)?(?:بِ|كَ)?)[اࡸ]َ?/u, "$1ٱ");
  if (/وا۟[ۖ-ۛ۩]*$/u.test(original))
    other = other.replace(/واْ(?=[ۖ-ۛ۩]*$)/u, "وا۟");
  // A fully written alif versus a dagger alif after fatḥah is the
  // same length. Neither can match a short vowel on its own.
  return original.replace(/َٰ/gu, "َا") === other.replace(/َٰ/gu, "َا");
}

const markNames: Record<string, string> = {
  "َ":"fatḥah", "ُ":"ḍammah", "ِ":"kasrah", "ّ":"shaddah", "ْ":"sukūn",
  "ٓ":"madd sign", "ۥ":"small wāw", "ۦ":"small yāʾ", "ٰ":"superscript alif",
  "ࣰ":"open fatḥatān", "ࣱ":"open ḍammatān", "ࣲ":"open kasratān",
  "ٜ":"low dot", "۪":"outlined low dot", "۬":"high dot", "ۣ":"small low sīn", "۟":"rounded zero",
  "ً":"fatḥatān", "ٌ":"ḍammatān", "ٍ":"kasratān", "ۜ":"small sīn",
};

// Describe only the observed difference when no transmitted rule is indexed.
function writtenDifference(original: string, selected: string) {
  const letters = (word: string) => word.replace(/[\p{M}ۥۦ]/gu, "");
  if (!selected) return "Omitted in this reading";
  if (letters(original) !== letters(selected))
    return "Letter change from " + letters(original) + " to " + letters(selected);
  let start = 0, end = 0;
  while (start < original.length && original[start] === selected[start]) start++;
  while (end < Math.min(original.length,selected.length)-start &&
    original.at(-1-end) === selected.at(-1-end)) end++;
  const before = original.slice(start,original.length-end);
  const after = selected.slice(start,selected.length-end);
  if (!after && markNames[before]) return "Without the " + markNames[before] + " in Ḥafṣ";
  if (!before && markNames[after]) return "Additional " + markNames[after];
  if (markNames[before] && markNames[after]) return markNames[after] + " in place of " + markNames[before];
  const marks = (part: string) => Array.from(part, c => markNames[c] ?? c).join(" ");
  if (!before) return "Additional " + marks(after);
  if (!after) return "Without " + marks(before);
  return "Mark change from " + marks(before) + " to " + marks(after);
}

const pronunciation: Record<string,string> = {
  "حذف الألف": "Omit the alif",
  "إدغام الميم في الميم عند الوصل": "Merge the two mīms when joining",
  "إشمام الصاد زايًا": "Give the ṣād a trace of the zāy sound",
  "صلة ميم الجمع عند الوصل": "Add a linking wāw after the plural mīm when joining",
  "ضم الهاء": "Read the hāʾ with ḍammah",
  "السكت على كل حرف": "Pause briefly without breathing after each letter",
  "صلة هاء الضمير": "Lengthen the pronoun hāʾ when joining",
  "صلة ميم الجمع": "Add a linking wāw after the plural mīm",
  "إدغام الهاء في الهاء عند الوصل": "Merge the two hāʾs when joining",
  "إبدال الهمزة واوًا": "Replace the hamzah with wāw",
  "تغليظ اللام": "Pronounce the lām with a heavy sound",
  "النقل وترقيق الراء": "Transfer the hamzah’s vowel and pronounce the rāʾ lightly",
  "قرأ بصلة ميم الجمع وصلا.": "Add a linking wāw after the plural mīm when joining",
  "قصر المد المنفصل في هذا الوجه": "Use the short length for madd munfaṣil in this reading option",
  "قصر المنفصل": "Use the short length for madd munfaṣil",
  "قرأ بإبدال الهمزة الساكنة حرفا مديا من جنس حركة ما قبلها.": "Replace the vowelless hamzah with a long vowel matching the preceding vowel",
  "قرأ بالنقل وصلاً ووقفا.": "Transfer the hamzah’s vowel to the preceding consonant both when joining and when stopping",
  "قرأ بالإدغام الكبير.": "Merge the sounds using idghām kabīr",
  "قرأ بصلة هاء الضمير خلافا لجمهور القراء.": "Lengthen the pronoun hāʾ, unlike most reciters",
  "قرأ بإسكان الهاء، مع ترك الوقف بهاء السكت.": "Read the hāʾ with sukūn and omit the hāʾ of pause when stopping",
  "قرأ بالتقليل بلا خلاف عنه.": "Use a slight vowel inclination in all transmitted forms",
  "قرأ بضم هاء الضمير وصلاً ووقفا.": "Read the pronoun hāʾ with ḍammah when joining and stopping",
  "قرأ بالنقل مع ترك السكت.": "Transfer the hamzah’s vowel without a pause",
  "قرأ بفتح ياء الإضافة.": "Read the possessive yāʾ with fatḥah",
  "قرأ بالتقليل بخلف عنه.": "A slight vowel inclination is one transmitted option",
  "قرأ بصلة ميم الجمع وصلاً مع الإشباع.": "Fully lengthen the linking wāw after the plural mīm when joining",
  "قرأ بالإمالة بلا خلاف عنه.": "Use imālah in all transmitted forms",
  "قرأ بالتقليل بلا خلاف عنه وصلاً ووقفا.": "Use a slight vowel inclination when joining and stopping in all transmitted forms",
  "قرؤوا بإسكان ياء الإضافة.": "Read the possessive yāʾ with sukūn",
  "قرأ بالإمالة وصلاً ووقفا.": "Use imālah when joining and stopping",
  "قرأ بتحقيق الهمزة الأولى وتسهيل الهمزة الثانية.": "Pronounce the first hamzah fully and ease the second",
  "قرأ بإثبات الياء الزائدة في الحالين.": "Keep the additional yāʾ when joining and stopping",
  "قرأ بإثبات الياء الزائدة وصلاً وحذفها وقفا.": "Keep the additional yāʾ when joining and omit it when stopping",
  "قرأ بتثليث مد البدل.": "Three lengths are transmitted for madd al-badal",
  "قرأ بياء الغيب.": "Read with the third-person yāʾ",
  "قرأ بضم الهاء والميم وصلاً، وبكسر الهاء وإسكان الميم وقفا.": "When joining, give both hāʾ and mīm a ḍammah. When stopping, give hāʾ a kasrah and mīm a sukūn",
  "عند وصل الآيتين، قرأ بالنقل وصلاً ووقفا.": "When linking the verses, transfer the hamzah’s vowel whether continuing or stopping on the word",
  "قرأ بإدغام التاء.": "Assimilate the tāʾ",
  "قرأ بكسر الهاء والميم وصلاً، وبكسر الهاء وإسكان الميم وقفا.": "Read both hāʾ and mīm with kasrah when joining. When stopping, keep the kasrah on hāʾ and give mīm a sukūn",
  "قرأ بإشمام الكسرةِ الضمَّ.": "Give the kasrah a trace of ḍammah",
  "قرأ بتسهيل الهمزة الثانية، مع الإدخال.": "Ease the second hamzah and insert an alif between the two hamzahs",
  "قرأ بالرفع.": "Read with rafʿ",
  "قرأ بالإدغام الكبير، وله وجه الاختلاس.": "Use idghām kabīr. A shortened vowel is also transmitted",
  "قرؤوا (هُزُؤًا) بالهمزة مع ضم الزاي.": "Read هُزُؤًا with hamzah and a ḍammah on the zāy",
  "قرأ بتحقيق الهمزة الأولى، وإبدال الهمزة الثانية ياء مفتوحة.": "Pronounce the first hamzah fully and replace the second with a yāʾ carrying fatḥah",
  "قرؤوا بكسر الهمزة، مع تحقيقها.": "Pronounce the hamzah fully with kasrah",
  "قرأ بضم الهاء والميم وصلاً، وبضم الهاء وإسكان الميم وقفا.": "Read both hāʾ and mīm with ḍammah when joining. When stopping, keep the ḍammah on hāʾ and give mīm a sukūn",
  "قرأ بنقل حركة الهمزة وصلاً ووقفا.": "Transfer the hamzah’s vowel when joining and stopping",
  "قرأ بإسقاط الهمزة الأولى مع القصر والمد، مع تحقيق الهمزة الثانية.": "Drop the first hamzah with either short or long madd and pronounce the second fully",
  "قرؤوا بالرفع.": "Read with rafʿ",
  "الإدغام بلا غنة": "Merge the sounds without nasalization",
  "بالسين": "Read the ṣād as sīn",
  "بالصاد": "Read the ṣād without the small sīn",
  "تسهيل الهمزة الثانية": "Ease the second hamzah",
  "السكت": "Pause briefly without taking a breath",
  "الإمالة": "Incline the vowel toward an ī sound",
  "الإخفاء عند الغين والخاء": "Conceal the nūn or tanwīn before غ or خ",
  "التقليل": "Use a slight vowel inclination",
  "قرأ بإشمام الصاد صوت الزاي.": "Give the ṣād a trace of the zāy sound",
};

const letterNames: Record<string, string> = {
  الدال: "dāl", الجيم: "jīm", الباء: "bāʾ", الضاد: "ḍād", الذال: "dhāl", التاء: "tāʾ",
  السين: "sīn", النون: "nūn", الصاد: "ṣād", الثاء: "thāʾ", اللام: "lām", الياء: "yāʾ",
  الميم: "mīm", العين: "ʿayn", الظاء: "ẓāʾ", الواو: "wāw", الفاء: "fāʾ", الراء: "rāʾ",
  الحاء: "ḥāʾ", الهمزة: "hamzah", الهمز: "hamzah", القاف: "qāf", الكاف: "kāf", الشين: "shīn",
  الزاي: "zāy", الغين: "ghayn", الهاء: "hāʾ", الطاء: "ṭāʾ", الخاء: "khāʾ", الألف: "alif",
};

function englishRule(rule: string): string | undefined {
  if (pronunciation[rule]) return pronunciation[rule];
  const merge = /^(?:أدغم|قرأ بإدغام|قرؤوا بإدغام) (ال[^ ]+) في (ال[^ ]+)\.$/u.exec(rule);
  if (merge && letterNames[merge[1]] && letterNames[merge[2]])
    return "Merge " + letterNames[merge[1]] + " into " + letterNames[merge[2]];
  const vowel = /^(?:قرأ|قرؤوا) ب(ضم|كسر|فتح|إسكان|تشديد) (ال[^ ]+)\.$/u.exec(rule);
  if (vowel && letterNames[vowel[2]]) {
    const names: Record<string,string> = {ضم:"ḍammah", كسر:"kasrah", فتح:"fatḥah", إسكان:"sukūn", تشديد:"shaddah"};
    return "Read " + letterNames[vowel[2]] + " with " + names[vowel[1]];
  }
}

export function readingRule(name: string, base: string, change?: Change) {
  if (!change) return;
  const original = comparable(base), selected = comparable(change.text);
  const same = original === selected;
  const comparison = () => same ? "Same written form as Ḥafṣ" : writtenDifference(original, selected);
  const lines = change.rule
    ? [...new Set(change.rule.split(" · "))].map(ar => ({ ar, en: englishRule(ar) }))
    : [];
  const fallback = !lines.length || lines.some(line => !line.en) ? comparison() : undefined;
  return { name, base, same, lines, fallback };
}
export type ReadingRule = NonNullable<ReturnType<typeof readingRule>>;

export function readingExplanation(name: string, base: string, change?: Change) {
  const rule = readingRule(name, base, change);
  if (!change || !rule) return;
  const reason = rule.lines.map(({ar,en}) => en ? ar + " — " + en : ar).join("\n") || rule.fallback;
  if (rule.same) return reason + " · Same written form as Ḥafṣ";
  return [reason, name + " · " + change.text, "Ḥafṣ · " + base].join("\n");
}

// Both Hamzah editions print a ring even when the index only records
// the accompanying sakt or assimilation. Outside التوراة restrict this
// to the reviewed -ār endings with kasrah or kasratān.
function hamzahTaqlil(text: string) {
  return text.replace(/(تَّوْر(?=َىٰة)|(?:قَر|بَو|قَهّ|بْر|شْر)(?=َار[ࣲِ]))َ/u, "$1۪");
}

// The imports conflate taqlil with imalah (Susi) or low mim (Duri).
// Before enrichment the three scan-confirmed words lack a taqlil label.
function readingMarks(id: Riwayah, ref: string, text: string, rule?: string) {
  if (id !== "susi" && id !== "duri-abu-amr") return text;
  if (!rule?.includes("تقليل") && ref !== "19:12:1" && ref !== "20:135:11" &&
      !(id === "duri-abu-amr" && ref === "39:56:4")) return text;
  return id === "susi" ? text.replace("ٜ", "۪") : text.replace(/(?<!ِ)ۭ/u, "۪");
}

// Use the same combining sequence as the Hafs sakt in مَنْ رَاقٍ.
// CGJ keeps the small sin after the underlying vowel or sukun.
const sakt = "\u034f\u06dc";
function initialPauses(text: string) {
  return text.replace(/[ا-ي]ٓ?/gu, "$&" + sakt);
}

// These cross-word pauses are visible in the Khalaf scan but missing
// from the index, sometimes because the word has a separate lexical rule.
const khalafPauses = new Set(["3:15:1", "22:72:18", "36:35:5", "37:86:1",
  "43:24:1", "69:19:9", "93:11:4"]);

function hamzahPauses(id: Riwayah, ref: string, text: string, indexed: boolean, next: string) {
  const khalaf = id === "khalaf-hamzah";
  // In both Hamzah readings pause on the lam of the article before
  // hamzah and the ya of شيء. Preserve concurrent imalah and taqlil.
  const marked = text.replace(/(لْ)(?=ا[ٕٔ]|ـٔ|[أإ])|(شَ(?:ا۟)?يْ)(?=ء|ـٔ)/u, "$&" + sakt);
  if (!khalaf) return marked;
  if (ref === "29:1:1") return text + sakt;
  const separate = marked === text
    ? indexed || khalafPauses.has(ref)
    : /^(?:ا[ٕٔ]|[أإء])/u.test(next);
  if (!separate) return marked;
  // A word such as شيئًا إِلَّا can carry both pauses. Keep silent
  // alifs and end-of-phrase signs after the mark.
  return marked.replace(/(?:ْ|[ًٌٍ]ّ?)(?=(?:ا۟?|ى)?[ۖ-ۛ]*$)/u, "$&" + sakt);
}

// Validate the complete sheet before showing any words, including unchanged
// anchors. A response from a previously selected reading must never leak in.
export function importedChanges(id: Riwayah, page: number, words: Map<string,string>, data?: ImportedPage): Changes | undefined {
  if (!data?.words || data.reading !== id || data.page !== page ||
      !words.size || Object.keys(data.words).length !== words.size) return;
  const changes: Changes = {};
  const hamzah = id === "khalaf-hamzah" || id === "khallad";
  const anchors = Array.from(words);
  for (const [index, [ref, base]] of anchors.entries()) {
    const pair = data.words[ref];
    if (!Array.isArray(pair) || pair[0] !== base || pair.length < 1 || pair.length > 3) return;
    if (pair.length >= 2 && (typeof pair[1] !== "string" || (pair.length === 3 && typeof pair[2] !== "string"))) return;
    if (pair.length === 1 && !hamzah) continue;
    // The index duplicates the pause on قُلْ onto the following إِنَّ.
    if (id === "khalaf-hamzah" && ref === "3:73:8" && pair[2] === "السكت") continue;
    const source = uthmaniToken(ref, pair[1] ?? base);
    let text = hamzah ? hamzahTaqlil(source) : readingMarks(id, ref, source, pair[2]);
    const rules = pair[2]?.split(" · ") ?? [];
    if (hamzah) {
      if (text !== source && !pair[2]?.includes("تقليل")) rules.push("التقليل");
      const marked = hamzahPauses(id, ref, text, rules.includes("السكت"), anchors[index+1]?.[1] ?? "");
      if (marked !== text && !pair[2]?.includes("السكت")) rules.push("السكت");
      text = marked;
    } else if ((id === "ibn-wardan" || id === "ibn-jammaz") && pair[2]?.startsWith("السكت")) {
      text = initialPauses(text);
    }
    const rule = rules.join(" · ") || undefined;
    if (!rule && (pair.length === 1 || sameSpelling(uthmaniToken(ref,base), text))) continue;
    const layer = text.includes(sakt) && rules.some(r => r.includes("السكت")) ? "pause"
      : /صّ?ِۜرَٰط/u.test(text) ? siratLayer(text)
      : text.includes("اِٜ") ? "stacked" : "variant";
    changes[ref] = { text, rule, layer };
  }
  return changes;
}
