import { batch, createEffect, createSignal, on } from "solid-js";
import { auth, json, request, sessionKey, type Row } from "../../shared/data";

type Identity = {
  initialize(options: Record<string, unknown>): void;
  renderButton?(element: HTMLElement, options: Record<string, unknown>): void;
  prompt(): void;
  cancel(): void;
  disableAutoSelect(): void;
};
const identity = () => (window as Window & {
  google?: { accounts?: { id?: Identity } };
}).google?.accounts?.id;

let scriptReady: Promise<void> | undefined;
let initialized: Promise<Identity> | undefined;
let checking: Promise<Row | null> | undefined;
let signingIn = false;
export const [signInError, setSignInError] = createSignal("");
export const [signedInUser, setSignedInUser] = createSignal<Row | null>(null);

// Refresh account-dependent data on mount and after an interactive login.
const [signInVersion, advanceSignIn] = createSignal(0);
export function onSessionReady(load: () => void) {
  createEffect(on(signInVersion, () => load()));
}

async function persistentToken(token: string) {
  if (!token.startsWith("hdb1.")) return token;
  const { data } = await request("/login/persistent", "POST", undefined, {
    headers: { Authorization: "Bearer " + token },
  });
  return data.token as string;
}

function clearSession() {
  // Record the logout so another tab cannot restore an old tab-scoped session.
  localStorage.setItem(sessionKey, "null");
  sessionStorage.removeItem(sessionKey);
  setSignedInUser(null);
}

export function currentUser() {
  const session = auth();
  if (!session) return Promise.resolve(null);
  return checking ??= (async () => {
    let token = session.token;
    try {
      const upgraded = await persistentToken(token);
      if (auth()?.token !== token) return null;
      if (upgraded !== token) {
        token = upgraded;
        localStorage.setItem(sessionKey, JSON.stringify({ ...session, token }));
      }
      const { user } = await json("/login/session");
      if (auth()?.token !== token) return null;
      if (!user) clearSession();
      setSignedInUser(user);
      return user;
    } catch (error) {
      if ((error as { status?: number }).status === 401 && auth()?.token === token) clearSession();
      throw error;
    }
  })().finally(() => { checking = undefined; });
}

export function loadGoogleServices() {
  if (identity()) return Promise.resolve();
  return scriptReady ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      if (identity()) resolve();
      else script.onerror?.(new Event("error"));
    };
    script.onerror = () => {
      script.remove();
      reject(Error("Google sign-in could not load."));
    };
    document.head.append(script);
  }).catch(error => { scriptReady = undefined; throw error; });
}

async function signIn({ credential }: { credential: string }) {
  if (!credential || signingIn) return;
  signingIn = true;
  setSignInError("");
  try {
    const csrf = crypto.randomUUID();
    document.cookie = "g_csrf_token=" + csrf + "; Path=/; SameSite=Strict";
    const result = await json("/login/google", "POST", { credential, g_csrf_token: csrf });
    const token = await persistentToken(result.token);
    localStorage.setItem(sessionKey, JSON.stringify({ uid: result.userId, token }));
    batch(() => {
      setSignedInUser(result.user || { uid: result.userId });
      advanceSignIn(version => version + 1);
    });
  } catch (error) {
    setSignInError(error instanceof Error ? error.message : "Google sign-in failed.");
  } finally {
    signingIn = false;
  }
}

export function googleSignIn() {
  return initialized ??= (async () => {
    const { googleClientId } = await json("/account/config");
    if (!googleClientId) throw Error("Google sign-in is not configured for this host.");
    await loadGoogleServices();
    const id = identity()!;
    id.initialize({ client_id: googleClientId, callback: signIn, auto_select: false,
      cancel_on_tap_outside: true, itp_support: true });
    return id;
  })().catch(error => { initialized = undefined; throw error; });
}

export async function promptGoogleSignIn() {
  setSignInError("");
  try { (await googleSignIn()).prompt(); }
  catch (error) { setSignInError(error instanceof Error ? error.message : "Google sign-in could not open."); }
}

export const [accountEditMode, updateAccountEditMode] = createSignal(typeof window !== "undefined" && localStorage.getItem("hadithdb_edit_mode")==="1");
export function setAccountEditMode(enabled: boolean) {
  updateAccountEditMode(enabled);
  if (enabled) localStorage.setItem("hadithdb_edit_mode", "1");
  else localStorage.removeItem("hadithdb_edit_mode");
  document.cookie = enabled ? "editMode=1; Path=/; SameSite=Lax; Max-Age=2592000"
    : "editMode=; Path=/; SameSite=Lax; Max-Age=0";
}

export async function signOut() {
  try {
    await json("/login/logout", "POST");
  } catch {
    setSignInError("Sign-out could not finish. Please try again.");
    return;
  }
  try { identity()?.disableAutoSelect(); }
  finally {
    clearSession();
    setAccountEditMode(false);
    location.replace(["/quran/review", "/mudhakkir"].includes(location.pathname) ? "/quran/review" : "/");
  }
}
