const hadith = {
  name: "Ḥadīth Unlocked", websiteName: "IslamDB", domain: "hadithunlocked.com", home: "/", logo: "/static/img/logo2.svg",
  touchIcon: "/static/img/apple-touch-icon.png", image: "/static/img/pwa/hadith-512.png",
  manifest: "/manifest.webmanifest",
};
const quran = {
  name: "Quran Unlocked", websiteName: "Quran Unlocked", domain: "quran.islamunlocked.com", home: "/quran", logo: "/static/img/quran-logo2.svg",
  touchIcon: "/static/img/quran-apple-touch-icon.png", image: "/static/img/pwa/quran-512.png",
  manifest: "/quran.webmanifest",
};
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
  if (servicePath.test(pathname) || serviceFile.test(pathname)) return;
  const target = isQuranPath(pathname) ? quran.domain : hadith.domain;
  if (hostname === target || hostname === "www." + target) return;
  return "https://" + target + pathname + url.search + url.hash;
}
