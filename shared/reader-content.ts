import { readerCachePolicy, type Content } from "./reader-cache-policy.js";

const alias = /^[a-z][a-z0-9_-]*$/;
const bookContents = /^\/(?:[a-z][a-z0-9_-]*|sharh\/[a-z][a-z0-9_-]*|quran\/(?:tafsir\/)?[a-z][a-z0-9_-]*)$/;
const versePath = /^\/(?:quran\/([^/]+)\/)?(?:quran|passage):([1-9]\d{0,2}):(0|[1-9]\d{0,2})(?:-([1-9]\d{0,2}))?$/;

function pageContent(path: string): Content {
  if (path === "/books" || path === "/quran/translations") return "library";
  if (path === "/quran") return "quran.metadata";
  const verse = versePath.exec(path);
  if (verse) {
    const [, edition, surah, start, end] = verse;
    if (+surah > 114 || +start > 286 || end && (+end < +start || +end > 286)) return "else";
    if (edition) return edition === readerCachePolicy.pinnedTranslationAlias ? "quran.ayah_translation" : "else";
    return end ? "quran.passage" : "quran.ayah";
  }
  if (/^\/quran\/[1-9]\d{0,2}$/.test(path)) return "quran.surah";
  const division = /^\/quran\/(juz|manzil)\/([1-9]\d?)$/.exec(path);
  if (division && Number(division[2]) <= (division[1] === "juz" ? 30 : 7)) return "quran.metadata";
  const sheet = /^\/quran\/page\/([1-9]\d{0,2})$/.exec(path);
  if (sheet && Number(sheet[1]) <= 604) return "quran.page";
  return bookContents.test(path) ? "table_of_contents" : "else";
}

export function readerContent([kind, arg, chapter, source]: unknown[]): Content {
  switch (kind) {
    case "shell":
      if (arg === "masthead" || arg === "menu" || arg === "footer" || arg === "search_control" || arg === "dock") return arg;
      return "else";
    case "search-control": return "search_control";
    case "book": return "book";
    case "quran-ayah-count": case "quran-headings": return "quran.surah";
    case "quran-audio": return "quran.surah_audio";
    case "edition-text": case "script-surah": return "quran.ayah_scripts";
    case "latest-articles": return "community.articles_latest";
    case "blog-archive": return arg === 0 ? "community.blog" : "else";
    case "hadith-toc": return "table_of_contents";
    case "book-settings-list": case "book-catalog": case "catalog-rows": return "library";
    case "sunnah-day": return "hadith.sunnah_of_the_day";
    case "library-home": return arg === "quran" ? "quran.metadata" : "bookshelf";
    case "mushaf": return "quran.page";
    case "canonical-outline": case "canonical-entries": case "canonical-headings":
    case "sharh-outline":
      return typeof arg === "string" && alias.test(arg) ? "table_of_contents" : "else";
    case "hadith-outline": case "canonical-reader-outline":
      if (chapter != null && !/^(children|0|[1-9]\d{0,2})$/.test(String(chapter))) return "else";
      return typeof arg === "string" && alias.test(arg) ? "table_of_contents" : "else";
    case "quran":
      if (typeof arg !== "string") return "else";
      if (/^\/(study-outline|page-outlines)\/[1-9]\d{0,2}$/.test(arg)) return "table_of_contents";
      if (/^\/(drawer|contents|navigation)$/.test(arg) || /^\/page-for-ref\/[1-9]\d{0,2}\/(0|[1-9]\d{0,2})$/.test(arg)) return "quran.metadata";
      return "else";
    case "page": {
      if (!Array.isArray(arg) || source) return "else";
      const path = "/" + arg.join("/");
      const page = chapter as {size?: number; offset?: number; explicitLimit?: boolean} | undefined;
      const first = page?.size === 25 && page.offset === 0;
      // Study and share request up to three 100-row chunks for a complete surah.
      const study = page?.size === 100 && [0, 100, 200].includes(page.offset ?? -1) &&
        (versePath.test(path) || path === "/quran/translations");
      return first || study ? pageContent(path) : "else";
    }
    default: return "else";
  }
}
