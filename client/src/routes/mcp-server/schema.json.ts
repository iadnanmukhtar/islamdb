import { request } from "../../shared/data";
export async function GET() {
  const { data } = await request("/mcp-schema");
  return Response.json(data, {
    headers: {
      "X-Robots-Tag": "noindex",
      "Cache-Control": "public, max-age=0, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
