import { translationChapterRoute } from "./quran-translation-routes.js";

export interface BookRedirects {
  aliases: [string, string][];
  translations: string[];
}

export function renamedBookPath(path: string, aliases: BookRedirects["aliases"]) {
  for (const [from, to] of aliases) {
    if (path === from || (path.startsWith(from) && /^[:/.]/.test(path.slice(from.length))))
      return to + path.slice(from.length);
  }
  return "";
}

export function resolveBookRedirect(path: string, catalog: BookRedirects) {
  const renamed = renamedBookPath(path, catalog.aliases);
  const chapter = (renamed || path).match(translationChapterRoute);
  if (chapter && Number(chapter[2]) >= 1 && Number(chapter[2]) <= 114 && catalog.translations.includes(chapter[1]))
    return "/quran/" + chapter[1] + "/" + Number(chapter[2]) + "/1";
  return renamed;
}

export const bookRedirectFile = "reader-book-redirects-v1.json";
