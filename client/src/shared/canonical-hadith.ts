import { isServer } from "solid-js/web";

export function canonicalHadithEnabled() {
  return isServer ? process.env.ISLAMDB_CANONICAL_HADITH === "true"
    : document.documentElement.dataset.canonicalHadith === "true";
}
