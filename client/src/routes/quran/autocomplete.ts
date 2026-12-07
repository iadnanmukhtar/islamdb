import type { APIEvent } from "@solidjs/start/server";
import { apiOrigin } from "../../shared/api-origin";
import { queryOriginHeaders } from "../../shared/query-origin";

// Legacy clients expect a JSON array and use either q or term for the query.
export async function GET({ request }: APIEvent) {
  const params = new URL(request.url).searchParams;
  const limit = Number(params.get("limit"));
  if (!params.get("q")) params.set("q", params.get("term") || "");
  for (const book of params.getAll("b[]")) params.append("b", book);
  params.set("area", "quran");
  params.set("mode", "mushaf");
  const result = await fetch(apiOrigin() + "/api/v1/search/suggestions?" + params, {
    headers: queryOriginHeaders(request),
    signal: request.signal,
  });
  if (!result.ok) return result;
  const { items } = await result.json();
  return Response.json(Number.isInteger(limit) && limit > 0 ? items.slice(0, limit) : items);
}
