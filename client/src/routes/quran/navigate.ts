import { queryOriginHeaders } from "../../shared/query-origin";
import { apiOrigin } from "../../shared/api-origin";
import type { APIEvent } from "@solidjs/start/server";

export async function GET({ request }: APIEvent) {
  const url = new URL(request.url);
  const origin = apiOrigin();
  const result = await fetch(origin + "/api/v1/reader/quran/navigate" + url.search, {
    headers: queryOriginHeaders(request),
    redirect: "manual",
    signal: request.signal,
  });
  const location = result.headers.get("location");
  if (location) {
    const target = new URL(location, origin);
    return new Response(null, { status: result.status, headers: { Location: target.pathname + target.search } });
  }
  return new Response(await result.text(), { status: result.status, headers: { "Content-Type": "text/plain" } });
}
