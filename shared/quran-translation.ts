export const defaultTranslationAlias = "en-saheeh-intl";
export const khattabAlias = "en-khattab";

export function restrictedTranslation(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase() === khattabAlias;
}

// These responses can include a different set of books after login.
export function translationCollection(path: string) {
  const route = path.split("?", 1)[0].replace(/\/+$/, "").toLowerCase();
  return ["/catalog/translation", "/library/quran", "/reader/quran/settings/translations",
    "/reader/autocomplete", "/pages", "/pages/books", "/pages/quran", "/search"].includes(route)
    || route.startsWith("/pages/quran/translations") || route.startsWith("/search/");
}
