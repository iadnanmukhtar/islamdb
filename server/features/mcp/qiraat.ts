import mushafBooks from "../quran/services/QuranMushafBooks.js";
import { riwayat } from "../../../shared/riwayat.js";
import { ilYasinHeadword, ilYasinRef } from "../../../shared/dictionary-key.js";
import { readingExplanation, type AyahDifference } from "../../../shared/riwayah-words.js";

export function comparisons(readings: Record<number, AyahDifference[]>) {
  return riwayat.slice(1).map(([id, alias, narrator, reader]) => ({
    alias, narrator: mushafBooks.data()?.transmissions[id]?.narrator ?? narrator,
    reader: mushafBooks.data()?.transmissions[id]?.reader ?? reader,
    differences: readings[id]?.map(({ ref, base, change }) => ({
      ref, hafs: base, reading: change.text, rule: change.rule ?? null,
    })) ?? null,
  }));
}

export async function qiraat(args: Record<string, any>, baseUrl: string) {
  const { surah, ayah } = args;
  const { wordNotes } = await import("../quran/qiraat.js");
  const notes = await wordNotes(surah, ayah, ayah);
  const { ayahReadings } = await import("../quran/ayahReadings.js");
  const reference = `quran:${surah}:${ayah}`;
  return {
    reference, url: `${baseUrl}/${reference}`,
    rules: notes.map(({ position, word, source, sections, markdown }) => ({
      position, source: source ?? null,
      word: `${surah}:${ayah}` === ilYasinRef && position === 3 ? ilYasinHeadword : word,
      sections: markdown != null ? [] : sections,
      markdown: markdown ?? null,
    })),
    baseline: mushafBooks.data()?.transmissions[1].name,
    comparisons: comparisons(await ayahReadings(surah, ayah)),
    coverage: "Differences reflect the displayed editions only. Null means unavailable. An empty list means no marked differences in this ayah. Consult the Arabic rules for pronunciation and alternative forms.",
  };
}

export function wordComparison(ref: string, hafs: string, edition: typeof riwayat[number], differences?: AyahDifference[]) {
  const [id, alias, narrator, reader] = edition;
  const change = differences?.find(item => item.ref === ref)?.change;
  return {
    ref, alias, narrator: mushafBooks.data()?.transmissions[id]?.narrator ?? narrator,
    reader: mushafBooks.data()?.transmissions[id]?.reader ?? reader, hafs,
    status: !differences ? "unavailable" : id === 1 ? "baseline" : change ? "different" : "no_marked_difference",
    reading: differences ? change?.text ?? hafs : null,
    rule: change?.rule ?? null,
    explanation: readingExplanation(mushafBooks.data()?.transmissions[id]?.name ?? narrator, hafs, change) ?? null,
  };
}

export async function qiraatWord(args: Record<string, any>, baseUrl: string) {
  const { surah, ayah, word, riwayah } = args;
  const edition = riwayat.find(([, alias]) => alias === riwayah);
  if (!edition) throw new Error("Unknown riwayah.");
  const { ayahReadingData } = await import("../quran/ayahReadings.js");
  const { tokens, readings } = await ayahReadingData(surah, ayah, edition[0]);
  const ref = [surah, ayah, word].join(":");
  const hafs = tokens.get(ref);
  if (!hafs) throw new Error("Quran word " + ref + " was not found.");
  const { recitationAudio } = await import("../quran/recitations.js");
  const audio = await recitationAudio(surah, ayah, edition[0]).catch(error => {
    if (error.status === 404 || error.status === 502) return null;
    throw error;
  });
  return {
    ...wordComparison(ref, hafs, edition, readings[edition[0]]),
    url: `${baseUrl}/quran:${surah}:${ayah}`,
    audio: audio && { ...audio, scope: "ayah" },
    playback: audio ? "Play URLs in sequence. Start and end are source ayah numbers. No word timestamps are available."
      : "Recording unavailable for this riwayah.",
  };
}
