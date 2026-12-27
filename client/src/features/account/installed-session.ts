import { recoveryRoute, sessionPrefix } from "../../../../shared/session-recovery";
import { readerApiPath } from "../../shared/api-path";
import { saveSession, storedSession } from "../../shared/session-storage";

export function isInstalledApp() {
  return (navigator as Navigator & { standalone?: boolean }).standalone ||
    matchMedia("(display-mode: standalone)").matches;
}

// Recovery and bearer validation can both fail while iOS reconnects, even
// when navigator.onLine stays true. Stop retrying until the next resume.
const delays = [1500, 5000];
let attempts = 0;
let timer: number | undefined;
let resume: (() => void) | undefined;

export function retryInstalledSession() {
  if (!resume || timer !== undefined || attempts >= delays.length || !navigator.onLine) return;
  timer = window.setTimeout(() => {
    timer = undefined;
    if (!document.hidden) resume?.();
  }, delays[attempts++]);
}

export function watchInstalledSession(check: () => void) {
  resume = check;
  function reconnect() {
    if (document.hidden || !navigator.onLine) return;
    clearTimeout(timer);
    timer = undefined;
    attempts = 0;
    check();
  }
  window.addEventListener("online", reconnect);
  document.addEventListener("visibilitychange", reconnect);
}

// Run before mounting so Notebook and other account-owned stores see the right
// owner on their first read. Even a stored "null" is a deliberate sign-out.
let recovering: Promise<void> | undefined;
export async function restoreInstalledSession() {
  if (!navigator.onLine || storedSession() !== undefined) return;
  return recovering ??= recover().catch(retryInstalledSession).finally(() => { recovering = undefined; });
}

async function recover() {
  const response = await fetch(readerApiPath("/login" + recoveryRoute), {
    method: "POST", mode: "same-origin", cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (response.status === 204) return;
  if (response.status !== 200) {
    if (response.status >= 500) retryInstalledSession();
    return;
  }
  const { uid, token, admin } = await response.json();
  if (typeof uid !== "string" || !uid || typeof token !== "string" || !token.startsWith(sessionPrefix))
    return retryInstalledSession();
  if (storedSession() === undefined) saveSession({ uid, token, admin: admin === true });
}
