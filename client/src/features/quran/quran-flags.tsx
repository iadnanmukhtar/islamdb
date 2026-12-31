import { createSignal, onMount } from "solid-js";
import { browserStorage } from "../../shared/browser-storage";
import { auth } from "../../shared/data";

const [revision, refresh] = createSignal(0);
const sessions = new Map<string, Set<string>>();

function flags() {
  const uid = auth()?.uid;
  const key = "quran-flags:" + (uid ? "user:" + uid : "guest");
  let values = sessions.get(key);
  if (!values) {
    values = new Set<string>();
    try {
      const saved = JSON.parse(browserStorage("localStorage")?.getItem(key) || "[]");
      if (Array.isArray(saved)) values = new Set(saved.filter(v => typeof v === "string"));
    } catch { /* Invalid or inaccessible storage starts empty. */ }
    sessions.set(key, values);
  }
  return { key, values };
}

export function useFlags() {
  // Apply browser-only highlights after Solid hydrates the server markup.
  const [ready, setReady] = createSignal(false);
  onMount(() => setReady(true));
  return (reference?: string) => {
    if (!ready() || !reference) return false;
    revision();
    return flags().values.has(reference);
  };
}

export function toggleFlag(reference: string) {
  const { key, values } = flags();
  if (!values.delete(reference)) values.add(reference);
  try {
    browserStorage("localStorage")?.setItem(key, JSON.stringify([...values]));
  } catch { /* Keep flags available in memory when storage is full. */ }
  refresh(n => n + 1);
}

export function FlagIcon(p: { active: boolean }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"
    stroke="currentColor" stroke-linejoin="round" stroke-width="1.4"
    fill={p.active ? "#ffc340" : "none"} color={p.active ? "#ffc340" : "inherit"}>
    <path d="M2 15V2Q5 0 8 2T14 2V10Q11 12 8 10T2 10" />
  </svg>;
}

export function AyahFlagAction(p: { reference: string; close: () => void }) {
  const flagged = useFlags();
  return (
    <button type="button" role="menuitem" onClick={() => {
      toggleFlag(p.reference);
      p.close();
    }}>
      <FlagIcon active={flagged(p.reference)} />
      {flagged(p.reference) ? "Unflag ayah" : "Flag ayah"}
    </button>
  );
}
