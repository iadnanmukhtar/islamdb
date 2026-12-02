import { batch, createEffect, createSignal, on } from "solid-js";
import { auth, json, type Row } from "../../shared/data";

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

export function currentUser() {
  if (!auth()) return Promise.resolve(null);
  return checking ??= json("/login/session").then(({ user }) => {
    if (!user) sessionStorage.removeItem("islamdb-session");
    setSignedInUser(user);
    return user;
  }).finally(() => { checking = undefined; });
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
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: result.userId, token: result.token }));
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

export function signOut() {
  try { identity()?.disableAutoSelect(); }
  finally { sessionStorage.removeItem("islamdb-session"); setAccountEditMode(false); location.replace(["/quran/review", "/mudhakkir"].includes(location.pathname) ? "/quran/review" : "/"); }
}
