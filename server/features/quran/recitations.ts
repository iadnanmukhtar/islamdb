import mushafBooks from "./services/QuranMushafBooks.js";
import { initialize } from "../study/studyGateway.js";
import { cachedReader } from "../../http/readerCache.js";
import { riwayat } from "../../../shared/riwayat.js";
import { load } from "cheerio";
import { HttpError } from "../../db.js";

const origin = "https://www.nquran.com";
const names: Record<number, string> = {
  ...Object.fromEntries(riwayat.map(([id, , name, teacher]) => [id, name + " ʿan " + teacher])),
  // A transmission path within Warsh, not a twenty-first riwāyah.
  5: "Warsh via al-Aṣbahānī",
};

async function source(path: string) {
  try {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(12000), redirect: "error" });
    if (response.ok) return await response.text();
  } catch { /* Handle network failures like unavailable upstream pages. */ }
  throw new HttpError(502, "Recitations are temporarily unavailable.");
}

export function parseRecitations(html: string, surah: number, ayah: number) {
  const $ = load(html);
  const entries = $(".blockrwaya").toArray().flatMap(el => {
    const row = $(el);
    const value = row.find("select option").first().attr("value") || "";
    const match = /^(\d+),(\d+),(\d+),(\d+)(?:-(\d+))?$/.exec(value);
    if (!match || +match[3] !== surah) return [];
    const [, reader, id, , start, end = start] = match;
    const images = row.find(".quran-page img").toArray().map(img => $(img).attr("src") || "");
    if (!images.length || !images.every(src => /^\/ar\/crop(firstpage|image)\.php\?/.test(src))) return [];
    return [{ id: +id, name: names[+id], arabic: row.find("h3").text().trim(),
      images: images.map(src => origin + src), reader, start: +start, end: +end }];
  });
  if (!entries.some(e => e.id === 1 && e.start === ayah))
    throw new HttpError(502, "No matching recitations found.");
  return entries;
}

export async function recitations(surah: number, ayah: number) {
  const path = "/ar/ayacompare/مقارنة-الآيات-بالروايات?sora=" + surah + "&aya=" + ayah;
  return { source: origin + path, entries: parseRecitations(await source(path), surah, ayah) };
}

// The source maps a single Ḥafṣ ayah to one or more numbered recordings.
export function recordingFiles(html: string, surah: number, start: number, end: number) {
  const $ = load(html);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start || end > 286)
    throw new HttpError(502, "Invalid recording range.");
  const files: string[] = [];
  for (let ayah = start; ayah <= end; ayah++) {
    const file = $('.aya[data-sora="' + surah + '"][data-aya="' + ayah + '"][data-fileexists="1"]').attr("data-file");
    if (!file) throw new HttpError(502, "Recording unavailable.");
    files.push(origin + "/ar/quranplayer/readaudio.php?mp3=" + encodeURIComponent(file));
  }
  return files;
}

export async function recording(surah: number, entry: ReturnType<typeof parseRecitations>[number]) {
  const { reader, id, start, end } = entry;
  const query = new URLSearchParams({ rewayano: String(id), sorano: String(surah), currentsora: String(surah),
    currentaya: String(start), qareeid: reader, sorafrom: String(surah), sorato: String(surah),
    ayafrom: String(start), ayato: String(end), page: "qplayercomp" });
  return recordingFiles(await source("/ar/quranplayer/ajax/nindex.php?" + query), surah, start, end);
}

const audioKey = (surah: number, ayah: number) => ["quran-audio", "riwayat", surah, ayah];

export async function recitationCatalog(surah: number, ayah: number) {
  await initialize();
  const catalog = await cachedReader(audioKey(surah, ayah), () => recitations(surah, ayah));
  // Resolve labels after the cache so previously fetched recordings also use the catalog.
  return { ...catalog, entries: catalog.entries.map(entry => ({
    ...entry, arabic: mushafBooks.names()["audio-" + entry.id] ?? entry.arabic,
  })) };
}

export async function recitationAudio(surah: number, ayah: number, id: number) {
  const { source, entries } = await recitationCatalog(surah, ayah);
  const entry = entries.find(row => row.id === id);
  if (!entry) throw new HttpError(404, "Recitation unavailable.");
  const urls = await cachedReader([...audioKey(surah, ayah), id], () => recording(surah, entry));
  if (!urls.length || urls.length !== entry.end - entry.start + 1)
    throw new HttpError(502, "Incomplete recording.");
  return { source, start: entry.start, end: entry.end, urls };
}
