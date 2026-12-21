export function tafsirSlug(alias = "") {
  return alias.replace(/^(?:(?:en|ar)-)?(?:tafsir-)?/, "");
}

// Islamic History has individual passage pages. Other Sīrah references open the chapter reader.
export const standaloneHistoryAlias = "history";

export function bookPath(type: string, alias: string) {
  if (type === "tafsir") return "/quran/tafsir/" + encodeURIComponent(tafsirSlug(alias));
  const prefix = type === "trans" ? "/quran/" : type === "sharh" ? "/sharh/" : "/";
  return prefix + encodeURIComponent(alias);
}
