import runtime from "../../../runtime.js";
import { regions } from "../../../../shared/reading-regions.js";

const highlights = ["mushaf-uthmani", "mushaf-indo-pak", "mushaf-warsh"];
// Both names are genitive in مُصْحَفُ … عَنْ … . These rules apply only
// to the vocalized names in reading-regions, including its diptotes.
function genitive(name: string) {
  if (name.startsWith("أَبُو ")) return name.replace("أَبُو ", "أَبِي ");
  if (name.startsWith("اِبْنُ ")) return name.replace("اِبْنُ ", "ابْنِ ");
  if (name === "خَلَفٌ الْعَاشِرُ") return "خَلَفٍ الْعَاشِرِ";
  if (name.startsWith("ال")) return name.normalize("NFC").replace(/ُّ$/, "ِّ");
  return name.replace(/ٌ$/, "ٍ").replace(/ُ$/, "َ");
}

function arabicTitle(narrator: string, reader: string) {
  const teacher = genitive(reader);
  const from = teacher.startsWith("ا") ? "عَنِ" : "عَنْ";
  return `مُصْحَفُ ${genitive(narrator)} ${from} ${teacher}`;
}

const editions = [
  { alias: "mushaf-uthmani", name_en: "Mushaf Uthmani (Ḥafṣ)", name: "الْمُصْحَفُ الْعُثْمَانِيُّ", href: "/quran/page?riwayah=hafs" },
  { alias: "mushaf-indo-pak", name_en: "Mushaf Indo-Pak (Ḥafṣ)", name: "الْمُصْحَفُ الْهِنْدِيُّ الْبَاكِسْتَانِيُّ", href: "/quran/page?script=indo-pak" },
  ...regions.flatMap(region => region.teachers.flatMap(teacher =>
    teacher.readings.filter(r => r.id !== "hafs").map(r => ({
      alias: "mushaf-" + r.id,
      name_en: "Mushaf " + r.name + " ʿan " + r.teacher,
      name: arabicTitle(r.arabic, teacher.arabic),
      href: "/quran/page?riwayah=" + r.id,
    })),
  )),
];

function catalog() {
  const quran = (runtime.books || []).find(book => book.alias === "quran");
  return editions.map(edition => ({
    ...edition,
    version: quran?.version || 1,
    type: "quran",
    virtual: 1,
    lang: "ar",
  }));
}

export default { catalog, highlights };
