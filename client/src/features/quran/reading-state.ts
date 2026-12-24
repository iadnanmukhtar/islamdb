import { createMemo, createSignal } from "solid-js";
import { useLocation } from "@solidjs/router";
import { riwayat, scriptsFor } from "../../../../shared/riwayat";
import { migrateWarshScript } from "../../shared/mushaf-url";
import { auth } from "../../shared/data";
import { studyAddress } from "./quran-study-data";
import { preferred } from "./mushaf-preference";
import { script } from "../settings/reader-settings";

export const fields: Record<string, string> = { "indo-pak": "body_indopak", warsh: "body_warsh", uthmani: "body" };

// The scrolling Mushaf tracks the visible page with replaceState. Keep script
// changes on the same history entry so an open book and its position survive.
const [addressRevision, refreshAddress] = createSignal(0);
export function mushafSearch(search: string) {
  addressRevision();
  return typeof window !== "undefined" && (window.location.pathname.startsWith("/quran/page/") || window.location.pathname === "/quran/review" || isStudyPath(window.location.pathname))
    ? window.location.search : search;
}

export function isStudyPath(path: string) {
  return !!studyAddress(path) || path.startsWith("/quran/translations/");
}

export function editionOf(field: string) {
  return Object.keys(fields).find(key => fields[key] === field) || "uthmani";
}

export function canonicalizeMushafScript(url: URL) {
  if (!migrateWarshScript(url.searchParams) && url.searchParams.get("script") !== "uthmani") return;
  // A script-only link selects Hafs. Keep that override when removing
  // the default script if a device or account could supply another pair.
  if (!url.searchParams.has("riwayah") && (auth()?.uid || preferred()))
    url.searchParams.set("riwayah", "hafs");
  url.searchParams.delete("script");
  replaceAddress(url);
}

export function replaceAddress(url: URL) {
  history.replaceState(history.state, "", url);
  refreshAddress(n => n + 1);
}

export function useReadingState() {
  const location = useLocation();
  const mushaf = () => location.pathname.startsWith("/quran/page/");
  const study = createMemo(() => isStudyPath(location.pathname));
  const review = () => {
    const params = new URLSearchParams(location.search);
    return location.pathname.replace(/\/$/, "") === "/quran/review" ||
      (mushaf() && (params.has("review") || params.has("reviewRef")));
  };
  const state = createMemo(() => {
    const params = new URLSearchParams(study() || mushaf() || review() ? mushafSearch(location.search) : "");
    if (review()) {
      const chosen = params.get("script") ?? (params.has("riwayah") ? "uthmani" : preferred()?.script);
      return { reading: riwayat[0], field: chosen === "indo-pak" ? "body_indopak" : "body" };
    }
    migrateWarshScript(params);
    const saved = (mushaf() || study()) && !params.has("riwayah") && !params.has("script") ? preferred() : undefined;
    const requested = riwayat.find(r => r[1] === (params.get("riwayah") ?? saved?.riwayah));
    const key = requested?.[1] === "warsh" ? "warsh" : params.get("script") ?? saved?.script;
    const candidate = key && Object.hasOwn(fields, key) ? fields[key] : mushaf() || requested ? "body" : script();
    const fallback = candidate === "body_warsh" ? "warsh" : "hafs";
    const reading = requested ?? riwayat.find(r => r[1] === fallback)!;
    const allowed = scriptsFor(reading[1]).map(s => fields[s]);
    return { reading, field: allowed.includes(candidate) ? candidate : "body" };
  });
  const field = () => state().field;
  const reading = () => state().reading;
  const readingName = () => reading()[2] + " ʿan " + reading()[3];
  const edition = () => editionOf(field());
  return { mushaf, study, review, field, reading, readingName, edition };
}
