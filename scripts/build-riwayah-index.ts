// Run after the riwayat text compilers and riwayah_explanations.py.
import { readFileSync, writeFileSync } from "node:fs";
import { riwayat } from "../shared/riwayat.js";
import { reviewedChanges, uthmaniToken } from "../shared/riwayah-words.js";

const read = (key: string | number) =>
  JSON.parse(readFileSync("var/qiraat-review/" + key + ".json", "utf8"));
const pending = read("draft-review");
if (!Array.isArray(pending) || pending.length) {
  throw Error(
    "Resolve outstanding riwayah review items before rebuilding the help index",
  );
}

const sheets = Array.from(
  { length: 604 },
  (_, i) =>
    read(i + 1).entries as { ref: string; text: string; notes?: string[] }[],
);
const groups = new Map<
  string,
  {
    ref: string;
    page: number;
    base: string;
    variant: string;
    kind: string;
    ids: string[];
  }
>();

const wordRule =
  /الرفع|النصب|الخفض|الجر|الخطاب|الغيب|التذكير|التأنيث|بفتح|بكسر|بضم|بإسكان|بحذف|بإثبات|بإضافة|الزائدة|بالتشديد|بتشديد|بتخفيف|بالتخفيف|بالتنوين|بغير تنوين|بلا تنوين|بترك التنوين|بسكون|بالجمع|بالإفراد|بالتثنية|بالألف بعد|بالتاء|بالياء|بياء ساكنة|بالنون|بنون العظمة|قرأ \(|قرؤوا \(/;
const performance =
  /حال الوصل|التقاء الساكنين|أدغم|مد البدل|بنقل|إسقاط الهمزة|الهاء والميم|ياء الإضافة|^ضم الهاء$|بضم الهاء مع تحقيق|باختلاس كسرة الراء|بتحقيق الهمزة الأولى|بالتنوين وصلاً، ووقف عليها بالياء|ميم الجمع|صلة هاء|هاء الضمير|إدغام|الإدغام|إشمام|الإشمام|إمالة|الإمالة|تقليل|النقل|بالنقل|المنفصل|تسهيل|إبدال الهمزة|السكت|ترقيق|تغليظ|غنة/;

function core(text: string) {
  return text
    .normalize("NFC")
    .replace(/[ـٜٓۖ-ۭ]/gu, "")
    .replace(/ٱ/g, "ا")
    .replace(/ࣰ/g, "ً")
    .replace(/ࣱ/g, "ٌ")
    .replace(/ࣲ/g, "ٍ")
    .replace(/([اى])ً$/u, "ً$1")
    .replace(/واْ$/u, "وا")
    .replace(/ىٰ/g, "ى")
    .replace(/َٰ/g, "َا")
    .replace(/ْ/g, "")
    .replace(/^(.)([َُِ]?)ّ/u, "$1$2");
}
const letters = (word: string) => word.replace(/\p{M}/gu, "");
function changeKind(a: string, b: string) {
  if (!b) return "Omission";
  if (b.includes(" "))
    return b.startsWith("مِن ") ? "Addition" : "Substitution";
  const x = letters(a),
    y = letters(b);
  if (x === y)
    return a.replace(/ّ/g, "") === b.replace(/ّ/g, "") ? "Shaddah" : "Vowel";
  return [...x].filter((c, i) => c !== y[i]).length > 1 && x.length === y.length
    ? "Substitution"
    : "Spelling";
}

for (const [, id] of riwayat.slice(1)) {
  const { pages } = read(id);
  for (const [i, sheet] of sheets.entries()) {
    const page = i + 1;
    const opening =
      page <= 2
        ? reviewedChanges(id, page, new Map(sheet.map((e) => [e.ref, e.text])))
        : undefined;
    if (!opening && !pages[page]) throw Error(id + " missing page " + page);
    for (const { ref, text, notes } of sheet) {
      const pair = pages[page]?.[ref];
      if (!opening && pair?.[0] !== text) throw Error(id + " mismatch " + ref);
      const base = uthmaniToken(ref, text);
      const raw = opening?.[ref]?.text ?? pair?.[1];
      if (raw === undefined) continue;
      const rule: string = opening?.[ref]?.rule ?? pair?.[2] ?? "";
      // The opening has both the lexical deletion and al-Sūsī’s contextual assimilation.
      let variant: string =
        ref === "1:4:1" ? "مَلِكِ" : uthmaniToken(ref, raw).replace(/ٜ/g, "َ");
      if (rule.includes("ميم الجمع"))
        variant = variant.replace(/مُۥٓ?/gu, base.includes("مْ") ? "مْ" : "م");
      if (base.includes("ٱ"))
        variant = variant.replace(/^((?:[وف]َ)?(?:بِ|كَ)?)اَ/u, "$1ٱ");
      const a = core(base),
        b = core(variant);
      if (a === b || !rule) continue;
      // The plural pronoun may carry a different connecting vowel even
      // when the accompanying rule only describes the hamzah.
      if (a.replace(/هِم([ُِ]?)$/u, "هُم$1") === b) continue;
      const farsh = notes?.some((n) => n.includes(":farsh:"));
      if (ref !== "1:4:1") {
        // A farsh reference is word-level. Each transmitter can also have
        // unrelated performance instructions at that same position.
        const main = rule
          .split(" · ")
          .map((part) => part.split("، مع ")[0])
          .find(
            (part) => !performance.test(part) && (farsh || wordRule.test(part)),
          );
        if (!main) continue;
        if (/هاء السكت|ويخفف التاء ابتداء|حال الابتداء بها/.test(rule))
          continue;
        if (
          /نقل|النقل|إبدال الهمزة|بحذف الهمزة مع ضم ما قبلها/.test(rule) &&
          !/الاستفهام|على الخبر/.test(rule)
        ) {
          // Naql and hamzah substitution can change both the carrier
          // and its marks even when the case ending is identical.
          if (
            a.slice(-2) === b.slice(-2) ||
            !/الرفع|النصب|الخفض|الجر|الغيب|الخطاب/.test(main)
          )
            continue;
        }
      }
      const key = ref + "/" + b;
      if (!groups.has(key))
        groups.set(key, {
          ref,
          page,
          base,
          variant,
          kind: changeKind(a, b),
          ids: [],
        });
      groups.get(key)!.ids.push(id);
    }
  }
}
const rows = [...groups.values()].sort((a, b) =>
  a.ref.localeCompare(b.ref, "en", { numeric: true }),
);
writeFileSync(
  "client/src/features/help/riwayah-index.json",
  "[\n" + rows.map((row) => JSON.stringify(row)).join(",\n") + "\n]\n",
);
