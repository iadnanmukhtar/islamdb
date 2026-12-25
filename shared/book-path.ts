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

export function introductionPath(base: string, number: number | string) {
  return base === "/quran" ? "/quran/" + number + "/introduction" : base + "/introduction/" + number;
}

// Older search generations retain the previous chapter-first URL.
export function canonicalIntroductionPath(url: string) {
  return url.replace(/^\/quran\/introduction\/(\d+)$/, (_, n) => introductionPath("/quran", n));
}
