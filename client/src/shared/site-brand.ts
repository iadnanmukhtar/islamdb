import { readerHostRedirect, siteBrand } from "../../../shared/reader-host.js";
export { readerHostRedirect, siteBrand, isQuranPath } from "../../../shared/reader-host.js";

// Each numbered or named sitemap contains one site's content. Both sites have
// their own index and updates file. Local single-origin readers serve both.
export function sitemapHostRedirect(url: URL) {
  // These numbered Quran files belonged to the old paginated sitemap.
  if (url.hostname === siteBrand("/quran").domain && /^\/sitemap-(?:1|3|4)\.txt$/.test(url.pathname))
    return new URL("/sitemap.xml", url).href;
  const match = /^\/sitemap-(2|tafsir-[\w-]+|1|articles|history|(?:records|virtual|sections)-\d+|sharh-[\w-]+)\.txt$/.exec(url.pathname);
  if (!match) return;
  const key = match[1];
  const contentPath = key === "2" || key.startsWith("tafsir-") ? "/quran" : "/books";
  const target = readerHostRedirect(new URL(contentPath, url));
  if (target) return new URL(url.pathname + url.search, target).href;
}
