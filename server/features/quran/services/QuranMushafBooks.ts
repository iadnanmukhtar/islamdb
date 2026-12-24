import { rows } from "../../../db.js";
import { readingNames } from "../../../../shared/reading-names.js";
import runtime from "../../../runtime.js";
import { regions } from "../../../../shared/reading-regions.js";

const highlights = ["mushaf-uthmani", "mushaf-indo-pak", "mushaf-warsh"];
let names = readingNames;
async function refresh() {
  const records = await rows("SELECT name_key, arabic FROM quran_reading_names").catch(error => {
    if (error.code !== "ER_NO_SUCH_TABLE") throw error;
    console.warn("Using bundled Qiraat labels until scripts/seed-reading-names.ts runs");
    return [];
  });
  names = { ...readingNames, ...Object.fromEntries(records.map(r => [r.name_key, r.arabic])) };
}

const editions = [
  { alias: "mushaf-uthmani", name_en: "Mushaf Uthmani (Ḥafṣ)", reading: "hafs", href: "/quran/page?riwayah=hafs" },
  { alias: "mushaf-indo-pak", name_en: "Mushaf Indo-Pak (Ḥafṣ)", reading: "hafs", href: "/quran/page?script=indo-pak" },
  ...regions.flatMap(region => region.teachers.flatMap(teacher =>
    teacher.readings.filter(r => r.id !== "hafs").map(r => ({
      alias: "mushaf-" + r.id,
      name_en: "Mushaf " + r.name + " ʿan " + r.teacher,
      reading: r.id,
      href: "/quran/page?riwayah=" + r.id,
    })),
  )),
];

function catalog() {
  const quran = (runtime.books || []).find(book => book.alias === "quran");
  return editions.map(edition => ({
    ...edition,
    name: names[edition.alias],
    version: quran?.version || 1,
    type: "quran",
    virtual: 1,
    lang: "ar",
  }));
}

export default { catalog, highlights, refresh, names: () => names };
