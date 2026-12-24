import { json } from "../../shared/data";

type Division = { num: number; title: string; title_en?: string; ref: string; target?: string; startPage?: number };
type Navigation = {
  surahs: { num: number; name: string; arabic: string; aliases: string[]; ayahs: number; coveredAyahs?: number[] }[];
  juz: Division[];
  manzil: Division[];
  pages: number;
  pageTargets?: { num: number; ref: string; juz?: number }[];
};

export function loadBookNavigation(tafsir?: string) {
  return json("/reader/quran/drawer" + (tafsir ? "/" + encodeURIComponent(tafsir) : "")) as Promise<Navigation>;
}

// Used as a Solid resource fetcher, which receives the source value on invocation.
export const loadDrawerNavigation = () => loadBookNavigation();
