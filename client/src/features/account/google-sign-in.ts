import { isNotebookApp } from "../../shared/notebook-path";
import { restoreInstalledSession, retryInstalledSession } from "./installed-session";
import { saveSession } from "../../shared/session-storage";
import { browserStorage, readerEditMode } from "../../shared/browser-storage";
import { batch, createEffect, createSignal, on, startTransition } from "solid-js";
import { auth, json, request, type Row } from "../../shared/data";

type Identity = typeof google.accounts.id;
const identity = () => window.google?.accounts?.id;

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

// Server renders are anonymous. Refresh account-only editions after hydration or sign-in.
export function onTranslationSession(refresh: () => void) {
  createEffect(on(() => signedInUser()?.uid, (uid, previous) => {
    // Keep the mounted page and its scroll position while member editions load.
    if (uid && uid !== previous) void startTransition(refresh);
  }));
}

async function persistentToken(token: string) {
  if (!token.startsWith("hdb1.")) return token;
  const { data } = await request("/login/persistent", "POST", undefined, {
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(10000),
  });
  if (!data?.token) throw Error("Could not save the account session.");
  return data.token as string;
}

function clearSession() {
  // Record the logout so another tab cannot restore an old tab-scoped session.
  saveSession(null);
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
        saveSession({ ...session, token });
      }
      const { data: { user } } = await request("/login/session", "GET", undefined, {
        cache: "no-store", signal: AbortSignal.timeout(10000),
      });
      if (auth()?.token !== token) return null;
      if (user === null || (user?.uid && user.uid !== session.uid)) {
        clearSession();
        return null;
      }
      if (!user?.uid) throw Error("Could not verify the account session.");
      if (session.admin !== (user.admin === true)) {
        saveSession({ ...session, token, admin: user.admin === true });
      }
      setSignedInUser(user);
      return user;
    } catch (error) {
      if (auth()?.token === token) {
        if ((error as { status?: number }).status === 401) clearSession();
        else retryInstalledSession();
      }
      throw error;
    }
  })().finally(() => { checking = undefined; });
}

// A launch without a connection may have skipped either recovery or validation.
let resuming = false;
export async function resumeInstalledSession() {
  if (resuming || signingIn || checking) return;
  resuming = true;
  try {
    const previous = signedInUser()?.uid;
    await restoreInstalledSession();
    if (signingIn) return;
    // An invalid session clears the account, including on HTTP 401. Network
    // failures keep it intact and schedule a retry in currentUser.
    await currentUser().catch(() => null);
    if (previous !== signedInUser()?.uid) advanceSignIn(version => version + 1);
  } finally {
    resuming = false;
  }
}

export function loadGoogleServices() {
  if (identity()) return Promise.resolve();
  if (!scriptReady) {
    scriptReady = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      const fail = () => {
        script.remove();
        scriptReady = undefined;
        reject(new Error("Google sign-in could not load."));
      };
      script.async = true;
      script.src = "https://accounts.google.com/gsi/client";
      script.onload = () => identity() ? resolve() : fail();
      script.onerror = fail;
      document.head.append(script);
    });
  }
  return scriptReady;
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
    saveSession({ uid: result.userId, token, admin: result.admin === true });
    batch(() => {
      setSignInRequested(false);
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
  if (!initialized) {
    initialized = Promise.all([json("/account/config"), loadGoogleServices()]).then(([config]) => {
      if (!config.googleClientId) throw new Error("Google sign-in is not configured for this host.");
      const id = identity()!;
      id.initialize({
        client_id: config.googleClientId,
        callback: signIn,
        auto_select: false,
        itp_support: true,
        cancel_on_tap_outside: false,
      });
      return id;
    }).catch(error => {
      initialized = undefined;
      throw error;
    });
  }
  return initialized;
}

export const [signInRequested, setSignInRequested] = createSignal(false);

export function promptGoogleSignIn() {
  setSignInError("");
  setSignInRequested(true);
}

export const [accountEditMode, updateAccountEditMode] = createSignal(typeof window !== "undefined" && readerEditMode());
export function setAccountEditMode(enabled: boolean) {
  updateAccountEditMode(enabled);
  const storage = browserStorage("localStorage");
  if (enabled) storage?.setItem("hadithdb_edit_mode", "1");
  else storage?.removeItem("hadithdb_edit_mode");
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
    if (isNotebookApp(location.pathname)) return location.replace(location.pathname);
    location.replace(["/quran/review", "/mudhakkir"].includes(location.pathname) ? "/quran/review" : "/");
  }
}
