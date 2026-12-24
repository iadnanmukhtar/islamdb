import { useReadingCatalog } from "./reading-catalog";
import { createMemo, createSignal } from "solid-js";
import { useLocation } from "@solidjs/router";
import { riwayat, scriptsFor } from "../../../../shared/riwayat";
import { migrateWarshScript } from "../../shared/mushaf-url";
import { auth } from "../../shared/data";
import { isQuranPath } from "../../shared/site-brand";
import { preferred } from "./mushaf-preference";
import { script } from "../settings/reader-settings";

export const fields: Record<string, string> = { "indo-pak": "body_indopak", warsh: "body_warsh", uthmani: "body" };

// The scrolling Mushaf tracks the visible page with replaceState. Keep script
// changes on the same history entry so an open book and its position survive.
const [addressRevision, refreshAddress] = createSignal(0);
export function mushafSearch(search: string) {
  addressRevision();
  return typeof window !== "undefined" && isQuranPath(window.location.pathname)
    ? window.location.search : search;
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
  const quran = () => isQuranPath(location.pathname);
  const review = () => {
    const params = new URLSearchParams(location.search);
    return location.pathname.replace(/\/$/, "") === "/quran/review" ||
      (/^\/quran\/page(?:\/\d+)?\/?$/.test(location.pathname) && (params.has("review") || params.has("reviewRef")));
  };
  const state = createMemo(() => {
    const params = new URLSearchParams(quran() ? mushafSearch(location.search) : "");
    if (review()) {
      const chosen = params.get("script") ?? (params.has("riwayah") ? "uthmani" : preferred()?.script);
      return { reading: riwayat[0], field: chosen === "indo-pak" ? "body_indopak" : "body" };
    }
    migrateWarshScript(params);
    const saved = quran() && !params.has("riwayah") && !params.has("script") ? preferred() : undefined;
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
  const catalog = useReadingCatalog();
  const transmission = () => catalog()?.transmissions[reading()[0]];
  const narratorName = () => transmission()?.narrator ?? reading()[2];
  const readingName = () => transmission()?.name ?? narratorName();
  const edition = () => editionOf(field());
  return { review, field, reading, readingName, narratorName, edition };
}
