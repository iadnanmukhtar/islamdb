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

export function readerApiPrefix({ hostname, pathname }: Pick<URL, "hostname" | "pathname">) {
  if (hostname === quran.domain) return "/quran/api/v1";
  if (hostname === hadith.domain || hostname === "www." + hadith.domain) return "/api/v1";
  return pathname.startsWith("/quran") ? "/quran/api/v1" : "/api/v1";
}

// Client-side navigation can change the path without going through the edge redirect.
export function readerPageHost(hostname: string, pathname: string) {
  if (hostname === quran.domain && !pathname.startsWith("/quran") && pathname !== "/offline")
    return hadith.domain;
  if ((hostname === hadith.domain || hostname === "www." + hadith.domain) && /^\/quran(?:[:/]|$)/.test(pathname))
    return quran.domain;
}
