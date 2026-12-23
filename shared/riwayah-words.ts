import type { Riwayah } from "./riwayat.js";

type Change = { text: string; layer: "mim" | "end" | "ha" | "medial" | "initial" | "variant" | "stacked" | "silah" | "assimilation" | "lam"; rule?: string };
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
  if (jafar) changes["2:1:1"] = { text: base["2:1:1"], layer:"variant", rule:"السكت على كل حرف" };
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
    changes["2:4:10"] = {text:base["2:4:10"],layer:"lam",rule:"السكت"};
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
  return text.replace(/ـ/g, "").normalize("NFC")
    // A different carrier for the same tanwīn or the article's waṣlah is
    // typography. Preserve actual vowel, madd and assimilation differences.
    .replace(/ا([ًࣰ])(?=[ۖ-ۛ۩]*$)/gu, "$1ا")
    .replace(/^((?:[وف]َ)?(?:بِ|كَ)?)اَ?ل(?=[َُِّْ])/u, "$1ٱل");
}

const markNames: Record<string, string> = {
  "َ":"fatḥah", "ُ":"ḍammah", "ِ":"kasrah", "ّ":"shaddah", "ْ":"sukūn",
  "ٓ":"madd sign", "ۥ":"small wāw", "ۦ":"small yāʾ", "ٰ":"superscript alif",
  "ࣰ":"open fatḥatān", "ࣱ":"open ḍammatān", "ࣲ":"open kasratān",
  "ٜ":"low dot", "۬":"high dot", "ۣ":"small low sīn", "۟":"rounded zero",
  "ً":"fatḥatān", "ٌ":"ḍammatān", "ٍ":"kasratān", "ۜ":"small sīn",
};

// Describe only the observed difference when no transmitted rule is indexed.
function writtenDifference(original: string, selected: string) {
  const letters = (word: string) => word.replace(/\p{M}/gu, "");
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

export function readingExplanation(name: string, base: string, change?: Change) {
  if (!change) return;
  const original = comparable(base), selected = comparable(change.text);
  const reason = change.rule
    ? [...new Set(change.rule.split(" · "))].map(rule =>
        pronunciation[rule] ? rule + " — " + pronunciation[rule] : rule).join("\n")
    : writtenDifference(original,selected);
  if (original === selected) return reason + " · Same written form as Ḥafṣ";
  return [reason, name + " · " + change.text, "Ḥafṣ · " + base].join("\n");
}

// Validate the complete sheet before showing any words, including unchanged
// anchors. A response from a previously selected reading must never leak in.
export function importedChanges(id: Riwayah, page: number, words: Map<string,string>, data?: ImportedPage): Changes | undefined {
  if (!data?.words || data.reading !== id || data.page !== page ||
      !words.size || Object.keys(data.words).length !== words.size) return;
  const changes: Changes = {};
  for (const [ref, base] of words) {
    const pair = data.words[ref];
    if (!Array.isArray(pair) || pair[0] !== base || pair.length < 1 || pair.length > 3) return;
    if (pair.length >= 2) {
      if (typeof pair[1] !== "string" || (pair.length === 3 && typeof pair[2] !== "string")) return;
      const text = uthmaniToken(ref,pair[1]);
      const original = uthmaniToken(ref,base);
      if (!pair[2] && comparable(text) === comparable(original)) continue;
      const layer = /صّ?ِۜرَٰط/u.test(text) ? siratLayer(text)
        : text.includes("اِٜ") ? "stacked" : "variant";
      changes[ref] = { text, rule: pair[2], layer };
    }
  }
  return changes;
}
