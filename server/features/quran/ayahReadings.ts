import { rows } from "../../db.js";
import { initialize } from "../study/studyGateway.js";
import { pageEdition, riwayat } from "../../../shared/riwayat.js";
import { importedChanges, reviewedChanges, uthmaniToken, type AyahDifference } from "../../../shared/riwayah-words.js";
import { mushaf } from "./passages.js";
import QuranMushaf from "./services/QuranMushaf.js";

// Validate against complete sheets before slicing out the requested ayah.
// A missing edition must not be reported as agreement with Hafs.
export async function ayahReadings(surah: number, ayah: number) {
  return (await ayahReadingData(surah, ayah)).readings;
}

export async function ayahReadingData(surah: number, ayah: number, selected?: number) {
  const tokens = new Map<string, string>();
  const result: Record<number, AyahDifference[]> = {};
  await initialize();
  const first = await QuranMushaf.pageForRef(surah, ayah);
  const last = await QuranMushaf.pageForRef(surah, ayah, {last:true});
  if (!first || !last) return { tokens, readings: result };
  const pages = Array.from({length:last-first+1}, (_, i) => first+i);
  const [sheets, records] = await Promise.all([
    Promise.all(pages.map(page => mushaf(String(page)))),
    last <= 2 || selected === 1 ? [] : rows("SELECT riwayah,page,edition,page_words FROM quran_riwayah_pages WHERE page BETWEEN ? AND ?", [first,last]),
  ]);
  const anchors = sheets.map(sheet => new Map<string,string>(sheet.words
    .filter(w => !Number(w.is_ayah_marker))
    .map(w => [w.surah + ":" + w.ayah + ":" + w.word, w.source_text || w.text])));
  const prefix = surah + ":" + ayah + ":";
  for (const words of anchors)
    for (const [ref, base] of words)
      if (ref.startsWith(prefix)) tokens.set(ref, uthmaniToken(ref, base));
  result[1] = [];
  for (const [id, reading] of riwayat.slice(1)) {
    if (selected !== undefined && selected !== id) continue;
    const differences: AyahDifference[] = [];
    const complete = pages.every((page, i) => {
      const words = anchors[i];
      const record = records.find(r => r.page === page && r.riwayah === reading && r.edition === pageEdition(reading,page));
      const changes = page <= 2 ? reviewedChanges(reading,page,words)
        : importedChanges(reading,page,words,{reading,page,words:record?.page_words});
      if (!changes) return false;
      for (const ref of words.keys()) {
        const change = changes[ref];
        if (tokens.has(ref) && change)
          differences.push({ref,base:tokens.get(ref)!,change});
      }
      return true;
    });
    if (complete) result[id] = differences;
  }
  return { tokens, readings: result };
}
