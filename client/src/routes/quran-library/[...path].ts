import { queryOriginHeaders } from "../../shared/query-origin";
import { apiOrigin } from "../../shared/api-origin";
import type { APIEvent } from "@solidjs/start/server";

export async function GET({ request }: APIEvent) {
  const { pathname } = new URL(request.url);
  if (
    !/^\/quran-library\/(editions\/[\w-]+|files\/[a-f0-9]{64})$/.test(pathname)
  )
    return new Response(null, { status: 404 });
  const headers = new Headers({ ...queryOriginHeaders(request), "Accept-Encoding": "identity" });
  const etag = request.headers.get("if-none-match");
  if (etag) headers.set("If-None-Match", etag);
  const origin = apiOrigin();
  const response = await fetch(origin + "/api/v1" + pathname, {
    headers,
    redirect: "manual",
  });
  const output = new Headers();
  for (const key of ["cache-control", "content-type", "etag", "vary"]) {
    const value = response.headers.get(key);
    if (value) output.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    headers: output,
  });
}
