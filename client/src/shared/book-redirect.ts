import { canonicalHeadingPath } from "../../../shared/hadith-toc/paths.js";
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

// Give the Study outline first chance to resolve slash addresses. Its
// missing-section screen can offer an ayah without silently selecting it.
function legacySection(path: string, search: string) {
  // Retired error URLs sometimes wrap the original translation and section.
  const wrapped = /^\/quran\/error\/(?:404|410)(\/quran\/(?:en-[a-z-]+\/)?([1-9]\d{0,2})\/([1-9]\d{0,2})(?:\/[1-9]\d{0,2})?)$/.exec(path);
  if (wrapped && parseRef(wrapped[2], wrapped[3])) return wrapped[1] + search;
  if (path === "/quran/error") {
    const params = new URLSearchParams(search);
    if (params.get("status") !== "404") return;
    const failed = /^\/quran(\/\d+\/\d+)(?:\?o=\d+)?$/.exec(params.get("ref") || "");
    if (!failed) return;
    path = failed[1];
    search = "";
  }
  const section = /^\/(?:tafseer\/)?([1-9]\d{0,2})\/([1-9]\d{0,2})$/.exec(path);
  if (section && parseRef(section[1], section[2]))
    return "/quran/" + section[1] + "/" + section[2] + search;
}

function legacyQuranPath(path: string, search: string) {
  const decoded = path.replace(/%3a/ig, ":");
  const scoped = decoded !== path && /^(\/quran\/[a-z][\w-]*)?\/(?:quran|passage):(\d+:\d+(?:-\d+)?)$/.exec(decoded);
  const comparison = /^\/quran\/error\/404\/quran\/translations\/(?:quran:)?(\d+[:/]\d+)$/.exec(decoded);
  const colon = /^\/(?:quran\/)?(\d+:\d+(?:-\d+)?)$/.exec(decoded);
  const ref = (scoped && scoped[2]) || comparison?.[1] || colon?.[1];
  const passage = ref && /^([1-9]\d{0,2})[:/]([1-9]\d{0,2})(?:-([1-9]\d{0,2}))?$/.exec(ref);
  if (!passage) return;
  const [, surah, start, end] = passage;
  const target = quranStudyPath(surah + ":" + start);
  if (!target || (end && (Number(end) < Number(start) || !parseRef(surah, end)))) return;
  const prefix = scoped ? scoped[1] || "" : comparison ? "/quran/translations" : "";
  return prefix + target + (end ? "-" + end : "") + search;
}

// Resolve old reader URLs before choosing the host for the destination.
export function readerAlias(pathname: string, search: string) {
  const path = pathname.replace(/\/+$/, "");
  const trimmed = path.replace(/(?:%20)+$/, "");
  const copied = trimmed !== path && /^\/[a-z][\w-]*(?:[/:]\d+){1,3}[a-z]?$/.test(trimmed);
  if (copied || (trimmed !== pathname && canonicalHeadingPath(trimmed)))
    return { path: trimmed + search, status: 301 };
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
  const section = legacySection(path, search);
  if (section) return { path: section, status: 302 };
  const passage = legacyQuranPath(path, search);
  if (passage) return { path: passage, status: 301 };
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
