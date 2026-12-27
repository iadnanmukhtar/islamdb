import { parseRef, quranStudyPath } from "@hadithdb/quran-review-core";

// These documents are served from the reader bundle, independently of the catalog.
export function isPublicPage(path: string) {
  return ["/about", "/credits", "/terms", "/html/terms.html", "/html/privacy.html"].includes(path);
}

// An edition's script is part of its destination. Carry other reader options through.
export function bookRedirectHref(target: string, incoming: URLSearchParams, hash = "") {
  const url = new URL(target, "http://localhost");
  const fixed = new Set(url.searchParams.keys());
  for (const [key, value] of incoming) if (!fixed.has(key)) url.searchParams.append(key, value);
  return url.pathname + url.search + (url.hash || hash);
}

// Resolve old reader URLs before choosing the host for the destination.
export function readerAlias(pathname: string, search: string) {
  const path = pathname.replace(/\/+$/, "");
  const copied = /^(\/[a-z][\w-]*(?:[/:]\d+){1,3}[a-z]?)(?:%20)+$/.exec(path);
  if (copied) return { path: copied[1] + search, status: 301 };
  if (/^\/(?:recent|highlights|commented|titled|liked)$/.test(path))
    return { path: "/community" + search, status: 301 };
  if (/^\/(?:blog|recent|highlights|commented|titled|liked)\/(?:feed|rss)$/.test(path))
    return { path: "/feed.atom" + search, status: 301 };
  const tag = /^\/(quran\/)?tag\/([a-z0-9][a-z0-9_-]{0,79})$/i.exec(path);
  if (tag) {
    const term = tag[2].replace(/[-_]+/g, " ").trim();
    const target = (tag[1] ? "/quran" : "/") + "?q=" + encodeURIComponent(term);
    return { path: bookRedirectHref(target, new URLSearchParams(search)), status: 302 };
  }
  const retired = /^\/(?:quran\/)?tafsir\/khadiri(?:\/(?:quran:)?(\d+)(?:[:/](\d+))?)?$/.exec(path);
  if (retired) {
    const target = retired[2] && quranStudyPath(retired[1] + ":" + retired[2]);
    return { path: (target || (retired[1] ? "/quran/" + retired[1] : "/quran/dictionary")) + search, status: 301 };
  }
  // /quran/2/3 is a Study section. Only the bare and old tafseer
  // slash forms use the second number as an ayah.
  const passage = /^\/(?:quran\/)?([1-9]\d{0,2})(?::|%3[Aa])([1-9]\d{0,2})(?:-([1-9]\d{0,2}))?$/.exec(path)
    || /^\/(?:tafseer\/)?([1-9]\d{0,2})\/([1-9]\d{0,2})(?:-([1-9]\d{0,2}))?$/.exec(path);
  if (passage) {
    const [, surah, start, end] = passage;
    const target = quranStudyPath(surah + ":" + start);
    if (target && (!end || (Number(end) >= Number(start) && parseRef(surah, end))))
      return { path: target + (end ? "-" + end : "") + search, status: 301 };
  }
  if (path === "/quran/review" || path === "/mudhakkir") {
    if (new URLSearchParams(search).has("help")) return { path: "/help/mudhakkir", status: 301 };
    if (path === "/mudhakkir") return { path: "/quran/review" + search, status: 302 };
  }
  if (path === "/quran/tafsir" || path === "/quran/translations" || path === "/sharh") {
    if (new URLSearchParams(search).has("q")) return;
    const type = path === "/sharh" ? "sharh" : path === "/quran/tafsir" ? "tafsir" : "translation";
    return { path: "/books?" + type + (search ? "&" + search.slice(1) : ""), status: type === "tafsir" ? 301 : 302 };
  }
}
