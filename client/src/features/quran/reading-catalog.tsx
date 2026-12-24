import { createContext, createResource, useContext, type ParentProps } from "solid-js";
import { useLocation } from "@solidjs/router";
import type { ReadingCatalog } from "../../../../shared/reading-catalog";
import { json } from "../../shared/data";
import { isQuranPath } from "../../shared/site-brand";
import { onReaderRefresh } from "../admin/reader-refresh";
import { InlineText } from "../admin/inline-text";

const Catalog = createContext<() => ReadingCatalog | undefined>(() => undefined);
export const useReadingCatalog = () => useContext(Catalog);

// One resource per rendered reader, shared across pages, ayat and selectors.
export function ReadingCatalogProvider(p: ParentProps) {
  const loc = useLocation();
  const needed = () => isQuranPath(loc.pathname) || /^\/help\/(qiraat|riwayat)/.test(loc.pathname)
    || loc.pathname === "/books" && loc.search.includes("mushaf");
  const [catalog, { refetch }] = createResource(needed,
    () => json("/reader/quran/reading-names") as Promise<ReadingCatalog>);
  onReaderRefresh(async () => { if (needed()) await refetch(); });
  return <Catalog.Provider value={() => catalog.error ? undefined : catalog()}>{p.children}</Catalog.Provider>;
}

export function ReadingLabel(p: { id: string; english?: boolean; text: string }) {
  return <InlineText kind="reading" id={p.id} field={p.english ? "name_en" : "arabic"}
    label={"Edit " + (p.english ? "English" : "Arabic") + " " + p.id.split("-")[0] + " name"}>
    {p.text}
  </InlineText>;
}
