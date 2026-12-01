import { request } from "../../shared/data";
export async function GET() {
  const { data } = await request("/mcp-schema");
  return Response.json(data, {
    headers: {
      "Cache-Control": "public, max-age=0, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
