import { isNotebookApp } from "../../shared/notebook-path";
import { restoreInstalledSession, retryInstalledSession } from "./installed-session";
import { activateAccount, changingAccount, reloadAccountPage, revokeSession, setChangingAccount, verifyAccount } from "./account-switcher";
import { otherAccounts, saveSession, type SavedAccount } from "../../shared/session-storage";
import { browserStorage, readerEditMode } from "../../shared/browser-storage";
import { batch, createEffect, createSignal, on, startTransition } from "solid-js";
import { auth, json, request, type Row } from "../../shared/data";

type Identity = typeof google.accounts.id;
const identity = () => window.google?.accounts?.id;

let scriptReady: Promise<void> | undefined;
let initialized: Promise<Identity> | undefined;
let checking: Promise<Row | null> | undefined;
export const [accounts, setAccounts] = createSignal<SavedAccount[]>([]);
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

function discardCurrent(remaining = otherAccounts()) {
  const [next, ...others] = remaining;
  if (next) {
    saveSession({ uid: next.uid, token: next.token }, others);
    reloadAccount();
    return true;
  }
  // Record the logout so another tab cannot restore an old tab-scoped session.
  saveSession(null);
  setSignedInUser(null);
  setAccounts([]);
  return false;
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
        discardCurrent();
        return null;
      }
      if (!user?.uid) throw Error("Could not verify the account session.");
      if (session.admin !== (user.admin === true)) {
        saveSession({ ...session, token, admin: user.admin === true });
      }
      setAccounts(otherAccounts());
      setSignedInUser(user);
      return user;
    } catch (error) {
      if (auth()?.token === token) {
        if ((error as { status?: number }).status === 401) discardCurrent();
        else retryInstalledSession();
      }
      throw error;
    }
  })().finally(() => { checking = undefined; });
}

// A launch without a connection may have skipped either recovery or validation.
let resuming = false;
export async function resumeInstalledSession() {
  if (resuming || changingAccount() || checking) return;
  resuming = true;
  try {
    const previous = signedInUser()?.uid;
    await restoreInstalledSession();
    if (changingAccount()) return;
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
  if (!credential || changingAccount()) return;
  const before = auth();
  setChangingAccount(true);
  setSignInError("");
  try {
    const csrf = crypto.randomUUID();
    document.cookie = "g_csrf_token=" + csrf + "; Path=/; SameSite=Strict";
    const result = await json("/login/google", "POST", { credential, g_csrf_token: csrf });
    const token = await persistentToken(result.token);
    if (before?.token !== auth()?.token) return;
    const previous = signedInUser();
    if (previous && previous.uid !== before?.uid) return;
    activateAccount({ uid: result.userId, token, admin: result.admin === true }, previous);
    if (before && before.uid !== result.userId) return reloadAccount();
    setAccounts(otherAccounts());
    batch(() => {
      setSignInRequested(false);
      setSignedInUser(result.user || { uid: result.userId });
      advanceSignIn(version => version + 1);
    });
  } catch (error) {
    setSignInError(error instanceof Error ? error.message : "Google sign-in failed.");
  } finally {
    setChangingAccount(false);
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
        // Ask the browser to handle the inline button. Keep account choice
        // explicit so adding a second account cannot auto-select the first.
        use_fedcm_for_button: true,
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

export const [signInRequested, setSignInRequested] = createSignal<false | "prompt" | "fallback">(false);

export function promptGoogleSignIn() {
  setSignInError("");
  // Some browsers withhold One Tap status. A deliberate retry can reach
  // the Google button without a timer opening a dialog over a live chooser.
  setSignInRequested(previous => previous ? "fallback" : "prompt");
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

function reloadAccount() {
  setAccountEditMode(false);
  reloadAccountPage();
}

async function changeAccount(action: (token: string) => Promise<void>) {
  const current = auth();
  if (!current || changingAccount() || current.uid !== signedInUser()?.uid) return;
  setChangingAccount(true);
  setSignInError("");
  try {
    await action(current.token);
  } catch {
    setSignInError("Could not change accounts. Please try again.");
  } finally {
    setChangingAccount(false);
  }
}

export function switchAccount(account: SavedAccount) {
  return changeAccount(async token => {
    const next = await verifyAccount(account);
    if (auth()?.token !== token) return;
    if (!next) {
      const remaining = otherAccounts().filter(item => item.uid !== account.uid);
      saveSession(auth(), remaining);
      setAccounts(remaining);
      setSignInError("This session expired. Sign in again to add the account.");
      return;
    }
    activateAccount(next, signedInUser());
    reloadAccount();
  });
}

export function signOut(all = false) {
  return changeAccount(async token => {
    const remaining = otherAccounts();
    if (all) {
      for (const account of remaining) await revokeSession(account.token);
      remaining.length = 0;
    }
    if (auth()?.token !== token) return;
    await revokeSession(token);
    if (auth()?.token !== token) return;
    identity()?.disableAutoSelect();
    if (discardCurrent(remaining)) return;
    setAccountEditMode(false);
    if (isNotebookApp(location.pathname)) return location.replace(location.pathname);
    location.replace(["/quran/review", "/mudhakkir"].includes(location.pathname) ? "/quran/review" : "/");
  });
}
