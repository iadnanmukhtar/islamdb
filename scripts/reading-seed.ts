import { narratorKey, readingNames } from "../shared/reading-names.js";
import { regions } from "../shared/reading-regions.js";
import { riwayat } from "../shared/riwayat.js";

// Initial values only. Subsequent runs preserve edited labels.
export function readingSeed() {
  const names = new Map<string, [string, string, string, string | null, string | null, number]>();
  function add(key: string, english: string, parent: string | null = null, narrator: string | null = null, arabic = readingNames[key]) {
    names.set(key, [key, arabic, english, parent, narrator, names.size]);
  }
  const books = [
    ["mushaf-uthmani", "Mushaf Uthmani (Ḥafṣ)", "hafs"],
    ["mushaf-indo-pak", "Mushaf Indo-Pak (Ḥafṣ)", "hafs"],
    ["quran-dictionary", "Quran Dictionary", ""],
  ];
  for (const region of regions) {
    const regionKey = "region-" + region.name.toLowerCase();
    add(regionKey, region.name, null, null, region.arabic);
    for (const teacher of region.teachers) {
      const reader = "reader-" + teacher.readings[0].id;
      add(reader, teacher.name, regionKey);
      for (const r of teacher.readings) {
        const [id] = riwayat.find(row => row[1] === r.id)!;
        const narrator = narratorKey(r.id);
        if (!names.has(narrator)) add(narrator, r.name);
        const label = r.name + " ʿan " + r.teacher;
        add("audio-" + id, label, reader, narrator);
        if (r.id === "warsh") add("audio-5", "Warsh via al-Aṣbahānī", reader, narrator);
        if (r.id !== "hafs") books.push(["mushaf-" + r.id, "Mushaf " + label, r.id]);
      }
    }
  }
  return { names, books };
}
