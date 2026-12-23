import { createSignal, onCleanup, onMount } from "solid-js";
import { riwayat, scriptsFor, type Riwayah } from "../../../../shared/riwayat";
import { browserStorage } from "../../shared/browser-storage";
import { auth } from "../../shared/data";
import { readPreferences, savePreferences } from "../settings/preferences";

type ReadingPair = { riwayah: Riwayah; script: string };
const [preferred, setPreferred] = createSignal<ReadingPair>();
export { preferred };
let pendingSave = Promise.resolve();
let revision = 0;

function preferenceKey(uid?: string) {
  return uid ? "mushaf-reading:user:" + uid : "mushaf-reading:device";
}

function validPair(value: unknown): ReadingPair | undefined {
  if (!value || typeof value !== "object") return;
  const {riwayah, script} = value as ReadingPair;
  const id = riwayat.find(row => row[1] === riwayah)?.[1];
  if (id && scriptsFor(id).some(name => name === script)) return {riwayah:id, script};
}

function cachePair(pair: ReadingPair, uid?: string) {
  setPreferred(pair);
  try {
    browserStorage("localStorage")?.setItem(preferenceKey(uid), JSON.stringify(pair));
  } catch { /* The current session can still use the selection. */ }
}

// Load once per reader, not for every leaf, toolbar and comparison panel.
export function useMushafDefault() {
  onMount(() => {
    const uid = auth()?.uid;
    const start = revision;
    let active = true;
    let local: ReadingPair | undefined;
    try {
      local = validPair(JSON.parse(browserStorage("localStorage")?.getItem(preferenceKey(uid)) || "null"));
    } catch { /* Ignore damaged device preferences. */ }
    setPreferred(local);
    onCleanup(() => { active = false; });
    if (!uid) return;
    void pendingSave.then(async () => {
      if (!active || auth()?.uid !== uid || revision !== start) return;
      const { quran } = await readPreferences();
      if (!active || auth()?.uid !== uid || revision !== start) return;
      const pair = validPair(quran);
      if (pair) cachePair(pair, uid);
    }).catch(() => { /* Keep the cached pair when offline. */ });
  });
}

export function rememberPair(pair: ReadingPair) {
  const uid = auth()?.uid;
  const current = ++revision;
  cachePair(pair, uid);
  if (!uid) return;
  // Serialize settings merges so a slower earlier selection cannot win.
  pendingSave = pendingSave.then(async () => {
    if (current === revision && uid === auth()?.uid) await savePreferences("quran", pair);
  }).catch(() => { console.warn("Mushaf selection saved on this device only."); });
}
