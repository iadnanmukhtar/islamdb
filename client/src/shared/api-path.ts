import { readerApiPrefix } from "./site-brand";
import { getRequestEvent, isServer } from "solid-js/web";

// Resolve at use time so client navigation and concurrent SSR requests use their own page.
export function readerApiPath(path: string) {
  const location = isServer
    ? new URL(getRequestEvent()?.request.url ?? "http://localhost/")
    : window.location;
  return readerApiPrefix(location) + path;
}

export function communityMediaUrl(value?: string) {
  return value?.replace(/^\/(?:api\/v1\/)?community\/(media|profile-photo)\//,
    (_, kind) => readerApiPath("/community/" + kind + "/"));
}
