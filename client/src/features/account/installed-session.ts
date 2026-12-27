import { recoveryRoute, sessionPrefix } from "../../../../shared/session-recovery";
import { readerApiPath } from "../../shared/api-path";
import { browserStorage, sessionKey } from "../../shared/browser-storage";

export function isInstalledApp() {
  return (navigator as Navigator & { standalone?: boolean }).standalone ||
    matchMedia("(display-mode: standalone)").matches;
}

// Run before mounting so Notebook and other account-owned stores see the right
// owner on their first read. Even a stored "null" is a deliberate sign-out.
export async function restoreInstalledSession() {
  if (!navigator.onLine) return;
  const storage = browserStorage("localStorage");
  const tab = browserStorage("sessionStorage");
  if (!storage) return;
  const missing = () => storage.getItem(sessionKey) === null && tab?.getItem(sessionKey) == null;
  try {
    if (!missing()) return;
    const response = await fetch(readerApiPath("/login" + recoveryRoute), {
      method: "POST", mode: "same-origin", cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (response.status !== 200) return;
    const { uid, token, admin } = await response.json();
    if (uid && token?.startsWith(sessionPrefix) && missing())
      storage.setItem(sessionKey, JSON.stringify({ uid, token, admin: admin === true }));
  } catch {
    // Offline starts, unavailable storage and old servers must not block the reader.
  }
}
