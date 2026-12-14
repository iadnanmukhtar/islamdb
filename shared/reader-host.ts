import shell from "./cache-policy/reader-shell.json" with { type: "json" };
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

// A link to "/" means the Hadith library. A request at the Quran domain root
// is a separate entry point that opens that domain's own library.
export function readerLink(path: string, hostname: string) {
  if (!path?.startsWith("/") || path.startsWith("//")) return path;
  if (hostname !== quran.domain && hostname !== hadith.domain && hostname !== "www." + hadith.domain) return path;
  const pathname = path.split(/[?#]/, 1)[0];
  if (servicePath.test(pathname) || serviceFile.test(pathname)) return path;
  const target = siteBrand(pathname).domain;
  return hostname === target || hostname === "www." + target ? path : "https://" + target + path;
}

export function readerHostRedirect(url: URL) {
  if (url.hostname === quran.domain && url.pathname === "/")
    return "https://" + quran.domain + quran.home + url.search + url.hash;
  const path = url.pathname + url.search + url.hash;
  const href = readerLink(path, url.hostname);
  if (href !== path) return href;
}
