import { queryLogUrl, readerUrlHeader } from "../../../server/http/queryUrl";

export function queryOriginHeaders(request?: Request, useReferrer = false): Record<string, string> {
  if (!request) return {};
  let url = new URL(request.url);
  if (useReferrer) {
    const referrer = URL.parse(request.headers.get("referer") || "");
    if (referrer?.origin === url.origin) url = referrer;
  }
  const path = queryLogUrl(url.pathname + url.search);
  return path ? { [readerUrlHeader]: path } : {};
}
