import { createRoot, createSignal, onCleanup, onMount } from "solid-js";
import { flagBatchSize, flagReferences, isFlagReference } from "../../../../shared/quran-flags";
import { browserStorage } from "../../shared/browser-storage";
import { auth, request } from "../../shared/data";
import { onSessionReady } from "../account/google-sign-in";

function readFlags(uid?: string) {
  const key = "quran-flags:" + (uid ? "user:" + uid : "guest");
  let saved;
  try {
    saved = JSON.parse(browserStorage("localStorage")?.getItem(key) || "null");
  } catch { /* Invalid or inaccessible storage starts empty. */ }
  // Only the original account-scoped array needs importing. A synced cache
  // must never re-add a flag removed on another device.
  const legacy = Array.isArray(saved);
  const values = new Set(flagReferences(legacy ? saved : saved?.flags));
  const pending = new Map<string, boolean>();
  if (uid) {
    for (const ref of legacy ? values : flagReferences(saved?.add)) pending.set(ref, true);
    for (const ref of flagReferences(saved?.remove)) pending.set(ref, false);
  }
  return { key, uid, values, pending, busy: false };
}

type Flags = ReturnType<typeof readFlags>;
const sessions = new Map<string | undefined, Flags>();
const [current, setCurrent] = createSignal<Flags | undefined>(undefined, { equals: false });

function publish(state: Flags) {
  const flags = [...state.values];
  const cached = state.uid ? { flags, ...changes(state.pending) } : flags;
  try {
    browserStorage("localStorage")?.setItem(state.key, JSON.stringify(cached));
  } catch { /* Keep in-memory flags when storage is unavailable. */ }
  if (state.uid === auth()?.uid) setCurrent(state);
}

function changes(pending: Map<string, boolean>) {
  const add: string[] = [], remove: string[] = [];
  for (const [ref, active] of pending) (active ? add : remove).push(ref);
  return { add, remove };
}

async function sync(state: Flags, retry = true) {
  if (!state.uid || state.busy) return;
  state.busy = true;
  try {
    do {
      if (state.uid !== auth()?.uid) return;
      const sent = new Map([...state.pending].slice(0, flagBatchSize));
      const { data } = await request("/user-settings/quran-flags", sent.size ? "POST" : "GET",
        sent.size ? changes(sent) : undefined,
        { cache: "no-store", keepalive: !!sent.size, signal: AbortSignal.timeout(15000) });
      if (state.uid !== auth()?.uid || !Array.isArray(data?.flags)) return;
      for (const [ref, active] of sent) {
        if (state.pending.get(ref) === active) state.pending.delete(ref);
      }
      state.values = new Set(flagReferences(data.flags));
      // Preserve toggles made while the request was in flight.
      for (const [ref, active] of state.pending) {
        if (active) state.values.add(ref);
        else state.values.delete(ref);
      }
      publish(state);
    } while (state.pending.size);
  } catch {
    // Retry transient failures once. Offline edits also survive reloads.
    if (retry && state.pending.size && navigator.onLine) {
      setTimeout(() => {
        if (state.pending.size) void sync(state, false);
      }, 5000);
    }
  } finally {
    state.busy = false;
  }
}

function resume() {
  const uid = auth()?.uid;
  const state = sessions.get(uid) ?? readFlags(uid);
  sessions.set(uid, state);
  if (current() !== state) setCurrent(state);
  void sync(state);
}

// All markers and word tooltips on a page share one account subscription.
let readers = 0;
let dispose: () => void;
export function useFlags() {
  const [ready, setReady] = createSignal(false);
  onMount(() => {
    if (++readers === 1) {
      dispose = createRoot(stop => {
        onSessionReady(resume);
        const visible = () => { if (!document.hidden) resume(); };
        document.addEventListener("visibilitychange", visible);
        window.addEventListener("online", resume);
        window.addEventListener("focus", resume);
        onCleanup(() => {
          document.removeEventListener("visibilitychange", visible);
          window.removeEventListener("online", resume);
          window.removeEventListener("focus", resume);
        });
        return stop;
      });
    }
    setReady(true);
    onCleanup(() => { if (--readers === 0) dispose(); });
  });
  return (reference?: string) => !!reference && ready() && !!current()?.values.has(reference);
}

export function toggleFlag(reference: string) {
  const state = current();
  if (!state || state.uid !== auth()?.uid || !isFlagReference(reference)) return;
  const active = !state.values.delete(reference);
  if (active) state.values.add(reference);
  if (state.uid) state.pending.set(reference, active);
  publish(state);
  void sync(state);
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
