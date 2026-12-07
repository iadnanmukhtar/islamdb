import { getRequestEvent, isServer } from "solid-js/web";
import { isQuranPath } from "./site-brand";

export function readerApiPath(suffix: string) {
  const page = isServer ? getRequestEvent()?.request.url : window.location.href;
  const prefix = page && isQuranPath(new URL(page).pathname) ? "/quran/api/v1" : "/api/v1";
  return prefix + suffix;
}
