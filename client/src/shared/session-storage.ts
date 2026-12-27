import { browserStorage, sessionKey } from "./browser-storage";

export type Session = { uid: string; token: string; admin?: boolean };

// Missing data can be recovered. A stored null records a deliberate sign-out.
function read(storage?: Storage): Session | null | undefined {
  try {
    const raw = storage?.getItem(sessionKey);
    if (raw == null) return;
    const value = JSON.parse(raw);
    if (value === null || (typeof value?.uid === "string" && value.uid &&
        typeof value.token === "string" && value.token)) return value;
  } catch { /* A broken entry must not prevent the reader from mounting. */ }
}

function write(storage: Storage | undefined, session: Session | null) {
  if (!storage) return false;
  try {
    storage.setItem(sessionKey, JSON.stringify(session));
    return true;
  } catch { return false; }
}

function remove(storage?: Storage) {
  try { storage?.removeItem(sessionKey); } catch { /* Storage may be restricted. */ }
}

export function storedSession() {
  const persistent = browserStorage("localStorage");
  const tab = browserStorage("sessionStorage");
  const saved = read(persistent);
  const legacy = read(tab);
  if (legacy !== undefined && (saved !== undefined || write(persistent, legacy))) remove(tab);
  return saved === undefined ? legacy : saved;
}

export function saveSession(session: Session | null) {
  const persistent = browserStorage("localStorage");
  const tab = browserStorage("sessionStorage");
  if (write(persistent, session)) {
    remove(tab);
    return;
  }
  // A full local store must not discard a successful sign-in. The recovery
  // cookie can still carry the session across subsequent Home Screen launches.
  if (write(tab, session)) {
    remove(persistent);
    return;
  }
  if (session) throw Error("Sign-in needs browser storage. Please allow site data and try again.");
  remove(tab);
  remove(persistent);
}
