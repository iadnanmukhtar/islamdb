import { auth, json, type Row } from "./data";
import { chooseScript } from "./reader-settings";

const key = "islamdb-reader-preferences";
export function devicePreferences(): Row {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}") || {};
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
  const current = await readPreferences();
  const next = { ...current, [group]: { ...current[group], [field]: value } };
  const saved = auth()
    ? (await json("/user-settings", "PUT", { settings: next })).settings
    : next;
  // Only reader preferences belong in device storage.
  const device = { ...devicePreferences(), [group]: saved[group] };
  apply(device);
  return saved;
}
