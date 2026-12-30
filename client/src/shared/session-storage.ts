import { browserStorage, sessionKey } from "./browser-storage";

export type Session = { uid: string; token: string; admin?: boolean };

export type SavedAccount = Pick<Session, "uid" | "token"> & { name: string; email: string };
type Stored = Session & { others?: SavedAccount[] };

function validSession(value: Partial<Session> | null): value is Session {
  return typeof value?.uid === "string" && !!value.uid && typeof value.token === "string" && !!value.token;
}

// Missing data can be recovered. A stored null records a deliberate sign-out.
function read(storage?: Storage): Stored | null | undefined {
  try {
    const raw = storage?.getItem(sessionKey);
    if (raw == null) return;
    const value = JSON.parse(raw);
    if (value === null || validSession(value)) return value;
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

function storedAccounts() {
  const persistent = browserStorage("localStorage");
  const tab = browserStorage("sessionStorage");
  const saved = read(persistent);
  const legacy = read(tab);
  if (legacy !== undefined && (saved !== undefined || write(persistent, legacy))) remove(tab);
  return saved === undefined ? legacy : saved;
}

// A pending write in a tab that has not yet reloaded must never inherit the
// next account's bearer, even if a beforeunload warning delays navigation.
let pageOwner: string | undefined;

// Keep inactive credentials out of the session passed to ordinary API consumers.
export function storedSession() {
  const saved = storedAccounts();
  if (!saved) return saved;
  pageOwner ??= saved.uid;
  if (saved.uid !== pageOwner) return null;
  const { others, ...active } = saved;
  return active;
}

export function otherAccounts(): SavedAccount[] {
  const saved = storedAccounts();
  if (!Array.isArray(saved?.others)) return [];
  return saved.others.filter(account => validSession(account) && account.uid !== saved.uid &&
    typeof account.name === "string" && typeof account.email === "string");
}

export function saveSession(active: Session | null, others = active ? otherAccounts() : []) {
  if (!active) pageOwner = undefined;
  const session: Stored | null = active && others.length ? { ...active, others } : active;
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
