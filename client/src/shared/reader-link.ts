import { getRequestEvent, isServer } from "solid-js/web";
import { readerHostRedirect, readerLink } from "../../../shared/reader-host";

export function readerHref(path: string) {
  // Older published articles can contain absolute references on the old host.
  if (/^https?:\/\//i.test(path)) {
    const url = URL.parse(path);
    return url && url.pathname !== "/" ? readerHostRedirect(url) || path : path;
  }
  if (!path?.startsWith("/")) return path;
  if (!isServer) return readerLink(path, window.location.hostname);
  const request = getRequestEvent()?.request;
  return request ? readerLink(path, new URL(request.url).hostname) : path;
}

// Static guides and information pages are authored as HTML.
export function publicPageLinks(markup: string) {
  return markup.replace(/href="(\/[^"]*)"/g, (_, path) => 'href="' + readerHref(path) + '"');
}
