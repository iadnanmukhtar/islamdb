import { readerHistory, recentSearches, type ReaderHistory } from "../../../../shared/reader-history";
import { auth, request } from "../../shared/data";
import { browserStorage } from "../../shared/browser-storage";

const guestKey = "hadithdb.recentSearches.v1";
let pending = Promise.resolve();

function cached(uid?: string): ReaderHistory {
  try {
    const storage = browserStorage("localStorage");
    if (uid) return readerHistory(JSON.parse(storage?.getItem("reader-history:" + uid) || "null"));
    const raw = storage?.getItem(guestKey);
    const searches = JSON.parse(raw || "[]");
    const page = Number(document.cookie.match(/(?:^|;\s*)quranMushafPage=(\d{1,3})(?:;|$)/)?.[1]);
    const history = readerHistory({ searches, page });
    const cleaned = JSON.stringify(history.searches);
    if (raw && raw !== cleaned) {
      try { storage?.setItem(guestKey, cleaned); } catch { /* Read-only storage. */ }
    }
    return history;
  } catch {
    return { searches: [] };
  }
}

export function historyFor(uid?: string, entry?: { search: string } | { page: number }) {
  if (entry && "search" in entry) {
    const search = recentSearches([entry.search])[0];
    entry = search ? { search } : undefined;
  }
  const sync = async () => {
    if (uid !== auth()?.uid) return { searches: [], page: undefined };
    let history = cached(uid);
    if (entry && "page" in entry) history.page = entry.page;
    if (entry && "search" in entry) history.searches = recentSearches([entry.search, ...history.searches]);
    if (uid) {
      try {
        const response = await request("/user-settings/history", entry ? "POST" : "GET", entry, { cache: "no-store", keepalive: !!entry });
        history = readerHistory(response.data);
      } catch { /* Use this account's local copy while offline. */ }
      if (uid !== auth()?.uid) return { searches: [], page: undefined };
    }
    try {
      const storage = browserStorage("localStorage");
      if (uid) storage?.setItem("reader-history:" + uid, JSON.stringify(history));
      else if (entry && "search" in entry) storage?.setItem(guestKey, JSON.stringify(history.searches));
      else if (entry) document.cookie = "quranMushafPage=" + entry.page + "; Path=/; Max-Age=31536000; SameSite=Lax";
    } catch { /* Storage may be disabled. */ }
    return history;
  };
  // Keep rapid page changes in order and wait for writes before reopening history.
  const result = pending.then(sync);
  pending = result.then(() => {}, () => {});
  return result;
}
