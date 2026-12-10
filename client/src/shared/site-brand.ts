import shell from "../../../shared/cache-policy/reader-shell.json" with { type: "json" };
const { hadith, quran } = shell.masthead.brands;
export function isQuranPath(path: string) {
  return /^\/(?:quran(?:[:/]|$)|passage:)/.test(path);
}
export function siteBrand(path: string) {
  return isQuranPath(path) ? quran : hadith;
}

// Shared resources must resolve on either origin, including service-worker and offline loads.
const servicePath = /^\/(?:api|quran\/(?:api|_build)|quran-library|mcp|static|assets|fonts|_build|_server|\.well-known|@vite|@fs|@id|node_modules)(?:\/|$)/;
const serviceFile = /^\/(?:mcp-server\/schema\.json|offline|sw\.js|pwa-manifest\.js|(?:manifest|quran)\.webmanifest|icon(?:192|512)\.png|apple-touch-icon(?:-precomposed)?\.png|favicon\.ico|ads\.txt|robots\.txt|feed\.atom|sitemap(?:-[\w-]+)?\.(?:xml|txt))$/;

export function readerHostRedirect(url: URL) {
  const { hostname, pathname } = url;
  if (hostname !== quran.domain && hostname !== hadith.domain && hostname !== "www." + hadith.domain) return;
  if (hostname === quran.domain && pathname === "/")
    return "https://" + quran.domain + quran.home + url.search + url.hash;
  if (servicePath.test(pathname) || serviceFile.test(pathname)) return;
  const target = isQuranPath(pathname) ? quran.domain : hadith.domain;
  if (hostname === target || hostname === "www." + target) return;
  return "https://" + target + pathname + url.search + url.hash;
}
