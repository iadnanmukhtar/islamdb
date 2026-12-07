// File routes own the native memorization, payment webhook, audio and v1 protocols.
export function legacyQuranApiPath(path: string, read: boolean) {
  if (path.startsWith("/quran/api/")) {
    const suffix = path.slice("/quran/api".length);
    if (/^\/(?:memorization|v1|proxy\/quran-audio)(?:\/|$)/.test(suffix) || /^\/payments\/webhook\/?$/.test(suffix)) return;
    if (/^\/tafsir(?:\/|$)/.test(suffix))
      return read ? "/api/v1/pages/quran" + suffix : undefined;
    if (/^\/(?:blog-comments|chatkit|client-errors|comments|community|content-items|content-translations|likes|login|notebook|payments|proxy|update|user-settings)(?:\/|$)/.test(suffix))
      return "/api/v1" + suffix;
  }
  if (!read) return;
  if (path === "/quran/navigation") return "/api/v1/reader/quran/drawer";
  if (/^\/quran-corpus\/\d+\/\d+$/.test(path))
    return path.replace("/quran-corpus", "/api/v1/reader/quran/corpus");
  if (/^\/quran\/(?:relationships|study-index|introductions\/[\w-]+|corpus-chapter\/\d+|text\/[\w-]+\/\d+|script\/[\w-]+|corpus\/\d+\/\d+|page-outlines\/\d+|page-data\/\d+|page-batch\/\d+(?:,\d+)*)$/.test(path))
    return "/api/v1/reader" + path;
}
