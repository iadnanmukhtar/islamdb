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
