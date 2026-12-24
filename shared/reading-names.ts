import { regions } from "./reading-regions.js";
import { riwayat } from "./riwayat.js";

// Both names are genitive in مُصْحَفُ … عَنْ … . These rules apply only
// to the vocalized names in reading-regions, including its diptotes.
function genitive(name: string) {
  if (name.startsWith("أَبُو ")) return name.replace("أَبُو ", "أَبِي ");
  if (name.startsWith("اِبْنُ ")) return name.replace("اِبْنُ ", "ابْنِ ");
  if (name === "خَلَفٌ الْعَاشِرُ") return "خَلَفٍ الْعَاشِرِ";
  if (name.startsWith("ال")) return name.normalize("NFC").replace(/ُّ$/, "ِّ");
  return name.replace(/ٌ$/, "ٍ").replace(/ُ$/, "َ");
}

function transmission(narrator: string, reader: string) {
  const teacher = genitive(reader);
  const from = teacher.startsWith("ا") ? "عَنِ" : "عَنْ";
  return `${narrator} ${from} ${teacher}`;
}

export const narratorKey = (id: string) => "narrator-" + (id === "duri-kisai" ? "duri-abu-amr" : id);

// Bootstrap data for new databases and offline readers.
export const readingNames: Record<string, string> = {
  "mushaf-uthmani": "الْمُصْحَفُ الْعُثْمَانِيُّ",
  "mushaf-indo-pak": "الْمُصْحَفُ الْهِنْدِيُّ الْبَاكِسْتَانِيُّ",
  "audio-5": "وَرْشٌ عَنْ نَافِعٍ مِنْ طَرِيقِ الْأَصْبَهَانِيِّ",
};
for (const { teachers } of regions) for (const teacher of teachers) {
  readingNames["reader-" + teacher.readings[0].id] = teacher.arabic;
  for (const r of teacher.readings) {
    const [id] = riwayat.find(row => row[1] === r.id)!;
    readingNames[narratorKey(r.id)] = r.arabic;
    readingNames["audio-" + id] = transmission(r.arabic, teacher.arabic);
    if (r.id !== "hafs")
      readingNames["mushaf-" + r.id] = "مُصْحَفُ " + transmission(genitive(r.arabic), teacher.arabic);
  }
}
