import { json } from "../../shared/data";

type Division = { num: number; title: string; ref: string; startPage?: number };
type Navigation = {
  surahs: { num: number; name: string; arabic: string; aliases: string[]; ayahs: number }[];
  juz: Division[];
  manzil: Division[];
  pages: number;
};

export function loadDrawerNavigation() {
  return json("/reader/quran/drawer") as Promise<Navigation>;
}
