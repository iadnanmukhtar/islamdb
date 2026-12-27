import { defaultTranslationAlias, khattabAlias } from "../../../../shared/quran-translation";
import { auth, json, type Row } from "../../shared/data";
import { chooseScript } from "./reader-settings";

const key = "islamdb-reader-preferences";
export const notebookCacheKey = (uid?: string) => uid ? key + ":notebook:" + uid : key;

export function cachedNotebook(uid?: string) {
  if (!uid) return devicePreferences().notebook;
  try { return JSON.parse(localStorage.getItem(notebookCacheKey(uid)) || "null"); }
  catch { return null; }
}

export function cacheNotebook(uid: string, values: unknown) {
  try { localStorage.setItem(notebookCacheKey(uid), JSON.stringify(values ?? {})); }
  catch { /* A successful account save still applies when storage is unavailable. */ }
}

export function devicePreferences(): Row {
  try {
    const prefs = JSON.parse(localStorage.getItem(key) || "{}") || {};
    if (prefs.translations?.preferredAlias === khattabAlias && !auth())
      prefs.translations.preferredAlias = defaultTranslationAlias;
    return prefs;
  } catch {
    return {};
  }
}
function apply(data: Row) {
  const script = (
    {
      uthmani: "body",
      "indo-pak": "body_indopak",
      warsh: "body_warsh",
    } as Record<string, string>
  )[data.quran?.script];
  if (script) chooseScript(script);
  localStorage.setItem(key, JSON.stringify(data));
}
export async function readPreferences() {
  if (!auth()) return devicePreferences();
  return (await json("/user-settings")).settings as Row;
}
export async function savePreference(
  group: string,
  field: string,
  value: unknown,
) {
  return savePreferences(group, { [field]: value });
}
export async function savePreferences(group: string, fields: Row) {
  const session = auth();
  const current = await readPreferences();
  const next = { ...current, [group]: { ...current[group], ...fields } };
  if (session?.uid !== auth()?.uid) throw new Error("Account changed before settings could be saved.");
  const saved = session
    ? (await json("/user-settings", "PUT", { settings: next })).settings
    : next;
  if (session?.uid !== auth()?.uid) throw new Error("Account changed while saving settings.");
  if (session && group === "notebook") {
    cacheNotebook(session.uid, saved.notebook);
    return saved;
  }
  // Only reader preferences belong in device storage.
  const device = { ...devicePreferences(), [group]: saved[group] };
  apply(device);
  if (group === "audio") window.dispatchEvent(new Event("islamdb-audio-preferences"));
  return saved;
}

export function tafsirPreferenceRank(book: {alias:string; language?:string}, order?: Record<string,string[]>) {
  const index = order?.[book.language === "ar" ? "ar" : "en"]?.indexOf(book.alias) ?? -1;
  return index < 0 ? Infinity : index;
}
