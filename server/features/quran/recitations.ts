import { load } from "cheerio";
import { HttpError } from "../../db.js";

const origin = "https://www.nquran.com";
const names: Record<number, string> = {
  1: "Ḥafṣ ʿan ʿĀṣim", 3: "Qālūn ʿan Nāfiʿ", 2: "Warsh ʿan Nāfiʿ",
  5: "Warsh via al-Aṣbahānī", 19: "al-Bazzī ʿan Ibn Kathīr", 28: "Qunbul ʿan Ibn Kathīr",
  20: "al-Dūrī ʿan Abī ʿAmr", 4: "al-Sūsī ʿan Abī ʿAmr", 26: "Hishām ʿan Ibn ʿĀmir",
  27: "Ibn Dhakwān ʿan Ibn ʿĀmir", 25: "Shuʿbah ʿan ʿĀṣim", 13: "Khalaf ʿan Ḥamzah",
  22: "Khallād ʿan Ḥamzah", 15: "Abū al-Ḥārith ʿan al-Kisāʾī", 21: "al-Dūrī ʿan al-Kisāʾī",
  29: "Ibn Wardān ʿan Abī Jaʿfar", 18: "Ibn Jammāz ʿan Abī Jaʿfar",
  24: "Ruways ʿan Yaʿqūb", 23: "Rawḥ ʿan Yaʿqūb", 17: "Isḥāq ʿan Khalaf", 16: "Idrīs ʿan Khalaf",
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
