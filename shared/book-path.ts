export function tafsirSlug(alias = "") {
  return alias.replace(/^(?:(?:en|ar)-)?(?:tafsir-)?/, "");
}

export function bookPath(type: string, alias: string) {
  if (type === "tafsir") return "/quran/tafsir/" + encodeURIComponent(tafsirSlug(alias));
  const prefix = type === "trans" ? "/quran/" : type === "sharh" ? "/sharh/" : "/";
  return prefix + encodeURIComponent(alias);
}
