import { Title } from "@solidjs/meta";
import { useLocation } from "@solidjs/router";
import { isQuranPath, siteBrand } from "./site-brand";

export type TitleParts = string | (string | false | null | undefined)[];

function tabBrand(path: string) {
  if (/^\/blog(?:\/|$)/.test(path)) return "Pearls of the Deep";
  return isQuranPath(path) ? siteBrand(path).name : "Hadith Unlocked";
}

// Keep published text intact. Only route-supplied parts receive separators.
export function BrowserTitle(p: { value: TitleParts; brand?: string }) {
  const loc = useLocation();
  const label = () => {
    const value = p.value;
    return typeof value === "string" ? value : value.filter(Boolean).join(" — ");
  };
  return <Title>{[label(), p.brand ?? tabBrand(loc.pathname)].filter(Boolean).join(" | ")}</Title>;
}

export function ayahTitleRange(reference: string) {
  return reference.replace(/^(\d+:)(\d+)-\1/, "$1$2–").replace("-", "–");
}
