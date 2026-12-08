import { contentBucket, readerCachePolicy } from "./reader-cache-policy.js";

const bookAlias = /^[a-z][a-z0-9_-]*$/;
const bookContents = /^\/(?:[a-z][a-z0-9_-]*|sharh\/[a-z][a-z0-9_-]*|quran\/(?:tafsir\/)?[a-z][a-z0-9_-]*)$/;
const translationAyah = /^\/quran\/([^/]+)\/quran:([1-9]\d{0,2}):([1-9]\d{0,2}|0)$/;

// Only canonical, bounded variants of these public routes qualify for pinning.
export function staticReaderPath(path: string) {
  if (path === "/books") return contentBucket("bookListingsAndMetadata") === "static";
  if (path === "/quran") return contentBucket("quranLandingPage") === "static";
  const division = /^\/quran\/(juz|manzil)\/([1-9]\d?)$/.exec(path);
  if (division) return contentBucket("quranNavigationAndDivisions") === "static" &&
    Number(division[2]) <= (division[1] === "juz" ? 30 : 7);
  const ayah = translationAyah.exec(path);
  if (ayah) return contentBucket("defaultMushafTranslationAyahs") === "static" &&
    ayah[1] === readerCachePolicy.pinnedTranslationAlias && Number(ayah[2]) <= 114 && Number(ayah[3]) <= 286;
  const sheet = /^\/quran\/page\/([1-9]\d{0,2})$/.exec(path);
  if (sheet) return contentBucket("mushafPages") === "static" && Number(sheet[1]) <= 604;
  return contentBucket("bookContentsAndOutlines") === "static" && bookContents.test(path);
}

export function staticReaderEntry([kind, arg, chapter, source]: unknown[]) {
  switch (kind) {
    case "home-card": return contentBucket("homepageRandomHadithCards") === "static";
    case "book-settings-list": case "book-catalog": return contentBucket("bookListingsAndMetadata") === "static";
    case "catalog": return defaultReaderPage(arg) && contentBucket("bookListingsAndMetadata") === "static";
    case "sunnah-day": return contentBucket("sunnahOfTheDayAndLinkedHadith") === "daily";
    case "library-home": return contentBucket(arg === "quran" ? "quranLandingPage" : "hadithHomepageShelves") === "static";
    case "mushaf": return contentBucket("mushafPages") === "static";
    case "canonical-outline": case "canonical-entries": case "canonical-headings":
    case "hadith-outline": case "canonical-reader-outline":
      return contentBucket("bookContentsAndOutlines") === "static" && typeof arg === "string" && bookAlias.test(arg) &&
        (chapter == null || /^(children|0|[1-9]\d{0,2})$/.test(String(chapter)));
    case "sharh-outline":
      return contentBucket("bookContentsAndOutlines") === "static" && typeof arg === "string" && bookAlias.test(arg) &&
        (chapter == null || bookAlias.test(String(chapter)));
    case "quran":
      return contentBucket("quranNavigationAndDivisions") === "static" && typeof arg === "string" &&
        (/^\/(drawer|contents|navigation)$/.test(arg) ||
         /^\/page-for-ref\/[1-9]\d{0,2}\/(?:0|[1-9]\d{0,2})$/.test(arg) ||
         /^\/(study-outline|page-outlines)\/[1-9]\d{0,2}$/.test(arg));
    case "page": return Array.isArray(arg) && !source && defaultReaderPage(chapter) && staticReaderPath("/" + arg.join("/"));
    default: return false;
  }
}
export function defaultReaderPage(page: unknown) {
  return !!page && typeof page === "object" && "size" in page && page.size === 25 &&
    "offset" in page && page.offset === 0 && !("explicitLimit" in page);
}
