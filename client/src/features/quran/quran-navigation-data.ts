import { isServer } from "solid-js/web";
import { json } from "../../shared/data";

type Division = { num: number; title: string; ref: string; startPage?: number };
type Navigation = {
  surahs: { num: number; name: string; arabic: string; aliases: string[]; ayahs: number }[];
  juz: Division[];
  manzil: Division[];
  pages: number;
};

let pending: Promise<Navigation> | undefined;
export function loadDrawerNavigation() {
  if (isServer) return json("/reader/quran/drawer") as Promise<Navigation>;
  return pending ??= json("/reader/quran/drawer").catch(error => {
    pending = undefined;
    throw error;
  }) as Promise<Navigation>;
}
