import "bootstrap/dist/js/bootstrap.bundle.min.js";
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
    if (event.storageArea === localStorage && (event.key === "islamdb-session" || event.key === null)) location.reload();
  });
  mount(() => <StartClient />, document.getElementById("app")!);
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

// AdSense displays a copy of the server-rendered page in a srcdoc frame.
// That document has no reader route for the client router to hydrate.
const isPreviewDocument = location.protocol === "about:" && location.pathname === "srcdoc";
if (!isPreviewDocument) startReader();
