import { browserStorage, sessionKey } from "./shared/browser-storage";
import { isInstalledApp, restoreInstalledSession, watchInstalledSession } from "./features/account/installed-session";
import { reloadAccountPage } from "./features/account/account-switcher";
import { resumeInstalledSession } from "./features/account/google-sign-in";
import { watchArticleCase } from "./shared/article-prefix";
import "bootstrap/dist/js/bootstrap.bundle.min.js";
import { canStartReader } from "./shared/reader-startup";
import { mount, StartClient } from "@solidjs/start/client";
// Move preferences written by older readers before the first component reads them.
function migratePreferences(storage: Storage, suffixes: string[]) {
  for (const suffix of suffixes) {
    const previous = "islamdb" + suffix;
    const value = storage.getItem(previous);
    if (value === null) continue;
    const key = "hadithdb" + suffix;
    if (storage.getItem(key) === null) storage.setItem(key, value);
    storage.removeItem(previous);
  }
}

function startReader() {
  if (
    document.getElementById("offline-entry") &&
    location.pathname !== "/offline"
  ) {
    (window as any).__offlineRoute =
      location.pathname + location.search + location.hash;
    history.replaceState(null, "", "/offline");
  }
  try {
    migratePreferences(localStorage, [
      "_content_font_size", "_edit_mode", ".readerLanguageColumns", ".recentSearches.v1",
    ]);
    migratePreferences(sessionStorage, [
      ".quranPassagePlaybackRate", "_quran_tafsir_alias", ":bmcWidgetDismissed",
      "_content_language", ".commandSearch.term.hadith", ".commandSearch.term.quran",
    ]);
  } catch { /* Some browsers disable storage. */ }
  window.addEventListener("storage", event => {
    if (event.storageArea === browserStorage("localStorage") && (event.key === sessionKey || event.key === null)) reloadAccountPage();
  });
  // A frozen history entry can miss the storage event when another tab signs out.
  const savedSession = () => browserStorage("localStorage")?.getItem(sessionKey);
  let sessionAtHide: string | null | undefined;
  window.addEventListener("pagehide", event => {
    if (event.persisted) sessionAtHide = savedSession();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted && sessionAtHide !== savedSession()) reloadAccountPage();
  });
  mount(() => <StartClient />, document.getElementById("app")!);
  const disconnect = watchArticleCase();
  import.meta.hot?.dispose(disconnect);
  const paths = document.getElementById("reader-static-paths");
  const warm = () => void import("./shared/data").then(({warmStaticReader}) =>
    warmStaticReader(JSON.parse(paths?.textContent || "[]")));
  const warmAfterLoad = () => {
    if ("requestIdleCallback" in window) window.requestIdleCallback(warm);
    else setTimeout(warm, 0);
  };
  if (document.readyState === "complete") warmAfterLoad();
  else window.addEventListener("load", warmAfterLoad, {once: true});
  if (import.meta.env.PROD && "serviceWorker" in navigator)
    navigator.serviceWorker.register("/sw.js").catch(() => {});
}

// AdSense captures the rendered HTML before displaying its script-free copy.
// Its capture browser and embedded copies only need the server-rendered reader.
if (canStartReader()) {
  if (isInstalledApp()) {
    watchInstalledSession(resumeInstalledSession);
    void restoreInstalledSession().then(startReader);
  } else startReader();
}
