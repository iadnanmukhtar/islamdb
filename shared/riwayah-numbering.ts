import type { Riwayah } from "./riwayat.js";
import { boundaries } from "./riwayah-boundaries.js";

type Profile = keyof typeof boundaries | "makki" | "nafi" | "rawh";
const profiles: Partial<Record<Riwayah, Profile>> = {
  qalun: "nafi", warsh: "nafi", bazzi: "makki", qunbul: "makki",
  hisham: "shami", "ibn-dhakwan": "shami",
  "ibn-wardan": "abuJafar", "ibn-jammaz": "abuJafar",
  "duri-abu-amr": "basri", susi: "basri", ruways: "basri", rawh: "rawh",
};

function indexChanges(profile: Profile, keys: string) {
  const changes = new Map<number, { ayah: number; word: number }[]>();
  for (const key of keys.split(/\s+/)) {
    // The NQuran Rawḥ edition retains both endings in al-Inshiqāq.
    if (profile === "rawh" && (key === "84:7" || key === "84:10")) continue;
    const [surah, ayah, word = 0] = key.split(":").map(Number);
    if (!changes.has(surah)) changes.set(surah, []);
    changes.get(surah)!.push({ ayah, word });
  }
  return changes;
}

const indexes = new Map<string, ReturnType<typeof indexChanges>>();

// Compute from the start of the surah so direct page loads and split ayat
// agree. Cloned markers retain the canonical action target and line position.
export function numberedWords<T extends Record<string, unknown>>(
  words: readonly T[], reading: Riwayah, imported?: Record<string,string>,
): readonly (T & { displayAyah?: number })[] {
  const profile = profiles[reading];
  if (!profile) return words;
  const keys = profile === "nafi" || profile === "makki" ? imported?.[profile]
    : boundaries[profile === "rawh" ? "basri" : profile];
  if (!keys) return [];
  const id = profile + keys;
  if (!indexes.has(id)) indexes.set(id, indexChanges(profile, keys));
  const index = indexes.get(id)!;
  const result: (T & { displayAyah?: number })[] = [];
  for (const row of words) {
    const marker = !!Number(row.is_ayah_marker);
    if (!marker) result.push(row);
    const ayah = Number(row.ayah);
    let number = ayah;
    let show = marker;
    for (const change of index.get(Number(row.surah)) ?? []) {
      if (change.ayah < ayah) number += change.word ? 1 : -1;
      else if (change.ayah === ayah) {
        if (!change.word && marker) show = false;
        if (change.word && (marker || change.word < Number(row.word))) number++;
        if (!marker && change.word === Number(row.word) && change.word) show = true;
      }
    }
    if (show) result.push(marker && number === ayah ? row :
      { ...row, is_ayah_marker: 1, displayAyah: number });
  }
  return result;
}
