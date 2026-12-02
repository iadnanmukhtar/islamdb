import { queryOriginHeaders } from "../../shared/query-origin";
import { apiOrigin } from "../../shared/api-origin";
import type { APIEvent } from "@solidjs/start/server";

export async function unsubscribePost({ request }: APIEvent) {
  const { pathname } = new URL(request.url);
  const type = request.headers.get("content-type") || "";
  const oneClick = /^(multipart\/form-data|application\/x-www-form-urlencoded)\b/i.test(type)
    && (await request.formData()).get("List-Unsubscribe") === "One-Click";
  const result = await fetch(apiOrigin() + "/api/v1" + pathname, { method: "POST", headers: queryOriginHeaders(request) });
  const headers = new Headers({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" });
  if (!result.ok) return new Response((await result.json()).error, { status: result.status, headers });
  if (oneClick)
    return new Response("OK", { headers });
  headers.set("Location", pathname + "?unsubscribed");
  return new Response(null, { status: 303, headers });
}
