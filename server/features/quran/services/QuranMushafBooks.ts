import type { RowDataPacket } from "mysql2";
import { pool } from "../../../db.js";
import { riwayat } from "../../../../shared/riwayat.js";
import type { ReadingCatalog, ReadingName } from "../../../../shared/reading-catalog.js";

const highlights = ["mushaf-uthmani", "mushaf-indo-pak", "mushaf-warsh"];
type Book = Record<string, any>;
type NameRow = ReadingName & { parent_key: string; narrator_key: string };
type Region = ReadingCatalog["regions"][number];

function buildCatalog(records: NameRow[], books: Book[]) {
  const byKey = new Map(records.map(r => [r.key, r]));
  const label = (r: ReadingName) => ({ key: r.key, name: r.name, arabic: r.arabic });
  const regions = new Map<string, Region>();
  const teachers = new Map<string, Region["teachers"][number]>();
  const transmissions: ReadingCatalog["transmissions"] = {};
  const searchNames = new Map<string, { ar: string; en: string }>();
  for (const r of records) {
    if (r.key.startsWith("region-")) regions.set(r.key, { ...label(r), teachers: [] });
    if (r.key.startsWith("reader-")) {
      const teacher = { ...label(r), readings: [] };
      regions.get(r.parent_key)!.teachers.push(teacher);
      teachers.set(r.key, teacher);
    }
    if (!r.key.startsWith("audio-")) continue;
    const number = Number(r.key.slice(6));
    // Recording 5 is a second path of Warsh, not an extra Mushaf.
    const id = riwayat.find(row => row[0] === (number === 5 ? 2 : number))![1];
    const teacher = teachers.get(r.parent_key)!;
    const narrator = byKey.get(r.narrator_key)!;
    transmissions[number] = { ...label(r), id, reader: teacher.name, narrator: narrator.name };
    const terms = searchNames.get(id) ?? { ar: "", en: "" };
    terms.ar += " " + [r.arabic, teacher.arabic, narrator.arabic].join(" ");
    terms.en += " " + [r.name, teacher.name, narrator.name].join(" ");
    searchNames.set(id, terms);
    if (number !== 5) teacher.readings.push({ ...label(narrator), id });
  }
  const dictionary = books.find(b => b.alias === "quran-dictionary")!;
  const data: ReadingCatalog = {
    regions: [...regions.values()], transmissions,
    dictionary: { id: dictionary.id, name: dictionary.name, name_en: dictionary.name_en },
  };
  const editions = books.filter(b => b.type === "mushaf").map(b => {
    const reading = b.properties.reading;
    const href = b.alias === "mushaf-indo-pak" ? "/quran/page?script=indo-pak" : "/quran/page?riwayah=" + reading;
    return { id: b.id, alias: b.alias, name: b.name, name_en: b.name_en, lang: b.lang, reading, href };
  });
  return { data, editions, searchNames, arabic: Object.fromEntries(records.map(r => [r.key, r.arabic])) };
}

let current: ReturnType<typeof buildCatalog> | undefined;
async function refresh(books: Book[]) {
  const [records] = await pool.execute<(NameRow & RowDataPacket)[]>("SELECT name_key AS `key`, name_en AS name, arabic, parent_key, narrator_key FROM quran_reading_names ORDER BY ordinal");
  current = buildCatalog(records, books);
}

export default {
  highlights, refresh, catalog: () => current?.editions ?? [],
  searchNames: (id: string) => current?.searchNames.get(id),
  data: () => current?.data, names: () => current?.arabic ?? {},
};
