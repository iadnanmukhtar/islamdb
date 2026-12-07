import { getRequestEvent, isServer } from "solid-js/web";

// Resolve at use time so client navigation and concurrent SSR requests use their own page.
export function readerApiPath(path: string) {
  const pathname = isServer
    ? new URL(getRequestEvent()?.request.url ?? "http://localhost/").pathname
    : window.location.pathname;
  return (pathname.startsWith("/quran") ? "/quran/api/v1" : "/api/v1") + path;
}

export function communityMediaUrl(value?: string) {
  return value?.replace(/^\/(?:api\/v1\/)?community\/(media|profile-photo)\//,
    (_, kind) => readerApiPath("/community/" + kind + "/"));
}
