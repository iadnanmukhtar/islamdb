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
const quranReaderPath = /^\/quran(?:[:/]|$)/;
export function isQuranPath(path: string) {
  return quranReaderPath.test(path) || path.startsWith("/passage:");
}
export function siteBrand(path: string) {
  return isQuranPath(path) ? quran : hadith;
}

// Root-level services used by the Quran reader must stay on its origin.
const readerServiceFiles = new Set([
  "/offline", "/sw.js", "/pwa-manifest.js", "/manifest.webmanifest", "/feed.atom",
  "/icon192.png", "/icon512.png", "/apple-touch-icon.png", "/apple-touch-icon-precomposed.png",
  "/favicon.ico", "/ads.txt", "/robots.txt",
]);
function isReaderService(path: string) {
  return readerServiceFiles.has(path) ||
    /^\/(?:api\/v1|static|assets|_build|_server|\.well-known)(?:\/|$)/.test(path) ||
    /^\/sitemap(?:-[\w-]+)?\.(?:xml|txt)$/.test(path);
}

export function readerHostRedirect(url: URL) {
  const path = url.pathname;
  let destination: string;
  if (url.hostname === quran.domain) {
    if (path.startsWith("/quran") || isReaderService(path)) return;
    destination = hadith.domain;
  } else {
    if (url.hostname !== hadith.domain && url.hostname !== "www." + hadith.domain) return;
    if (!quranReaderPath.test(path) || /^\/quran\/api(?:\/|$)/.test(path)) return;
    destination = quran.domain;
  }
  return "https://" + destination + path + url.search + url.hash;
}
