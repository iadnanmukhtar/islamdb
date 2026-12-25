// node --import tsx scripts/prepare-quranpedia-qiraat.mjs qiraat.json.gz rules.json
// rules.json is SELECT surah, ayah, readings FROM quran_qiraat_rules ORDER BY surah, ayah.
// Run index-qiraat-variations first for the Mushaf word anchors.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dictionaryKey as bare } from "../shared/dictionary-key.ts";
import { ruleKey } from "../server/features/quran/qiraat-key.ts";

const teachers = "نافع|ابن كثير|أبو عمرو|ابن عامر|عاصم|حمزة|الكسائي|أبو جعفر|يعقوب|خلف العاشر".split("|");
const names = "قالون|ورش|البزي|قنبل|الدوري|السوسي|هشام|ابن ذكوان|شعبة|حفص|خلف|خلاد|أبو الحارث|الدوري|ابن وردان|ابن جماز|رويس|روح|إسحاق|إدريس".split("|");
const labels = new Map();
const single = i => names[i] + " عن " + teachers[i >> 1].replace(/^أبو /, "أبي ");
names.forEach((_, i) => labels.set(single(i), [i]));
teachers.forEach((name, i) => labels.set(name, [2*i, 2*i+1]));

function describe(ids) {
  const parts = [];
  teachers.forEach((teacher, i) => {
    const pair = [2*i, 2*i+1].filter(id => ids.includes(id));
    if (pair.length) parts.push(pair.length === 2 ? teacher : single(pair[0]));
  });
  return parts.join(" وَ");
}

// Compare membership independently of display order and of recording IDs.
function consolidate(variants, lines) {
  const groups = new Map();
  const seen = new Set();
  for (const {qiraa_text, rewayat} of variants) {
    const text = qiraa_text?.trim();
    if (!text || !rewayat.length) return;
    if (!groups.has(text)) groups.set(text, []);
    for (const {rawi} of rewayat) {
      const i = rawi.id - 1;
      if (seen.has(i) || names[i] !== bare(rawi.name) || rawi.qiraa.id !== (i >> 1)+1 ||
          rawi.qiraa.short_name !== teachers[i >> 1]?.replace("خلف العاشر", "خلف")) return;
      seen.add(i);
      groups.get(text).push(i);
    }
  }
  if (seen.size !== 20 || groups.size < 2 || groups.size !== lines.length) return;
  const result = [];
  for (const line of lines) {
    const label = bare(line.split(":")[0]);
    const rest = label === "باقي الرواة";
    const ids = rest ? [...seen] : label.split(/\s+و(?!ردان)\s*/u).flatMap(part => labels.get(part) ?? [-1]);
    if (!ids.every(id => seen.delete(id))) return;
    const match = [...groups].find(([,group]) => group.length === ids.length && group.every(id => ids.includes(id)));
    if (!match) return;
    result.push((rest ? label : describe(ids)) + ": " + match[0]);
  }
  if (!seen.size) return result;
}

const dump = JSON.parse(gunzipSync(readFileSync(process.argv[2])));
const words = new Map();
const key = (ref, word) => ref + ":" + bare(word);
for (let page = 1; page <= 604; page++) {
  for (const {ref,text} of JSON.parse(readFileSync('var/qiraat-review/'+page+'.json')).entries) {
    const k = key(ref.slice(0,ref.lastIndexOf(":")), text);
    words.set(k, words.has(k) ? null : ref);
  }
}
const variants = new Map();
for (const {surah, ayah, qiraat} of dump.data) for (const group of qiraat) {
  const ref = words.get(key(surah+":"+ayah, group.ayah_word));
  if (ref) variants.set(ref, variants.has(ref) ? null : group.qiraat);
}
const rules = {};
for (const {surah, ayah, readings} of JSON.parse(readFileSync(process.argv[3]))) {
  for (const entry of readings) {
    const verse = surah+":"+ayah;
    const ref = verse+":"+entry.position;
    const group = variants.get(ref);
    const [general, ...extra] = entry.sections;
    if (!group || words.get(key(verse,entry.word)) !== ref || !general?.label.startsWith("الحالة العامة") ||
        entry.sections.some(s => s.source) || extra.some(s => s.lines.some(l => l !== "لا خلاف بين القراء في هذا الموضع")) ||
        general.lines.some(l => /وقف|بخلف|بوجهين/.test(l))) continue;
    const lines = consolidate(group, general.lines);
    if (lines) rules[ref] = {key:ruleKey(entry), lines};
  }
}
console.log(dump.license.version, Object.keys(rules).length, rules["26:1:1"]);
writeFileSync("server/features/quran/quranpedia-qiraat.json", JSON.stringify({version:dump.license.version, rules},null,2)+"\n");
