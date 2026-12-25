import { expect, test } from "@playwright/test";

test("MCP discovers, searches and pages through surah introductions", async ({ request }) => {
  const lookup = "lookup_quran_surah_introduction";
  let id = 0;
  async function rpc(name?: string, args?: Record<string, unknown>) {
    const response = await request.post("/mcp", {
      headers: { Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" },
      data: { jsonrpc: "2.0", id: ++id, method: name ? "tools/call" : "tools/list",
        params: name ? { name, arguments: args } : {} },
    });
    return response.json();
  }
  const tools = (await rpc()).result.tools.map((t: {name: string}) => t.name);
  expect(tools.filter((name: string) => name.includes("surah_intro"))).toEqual([lookup]);
  const matches = (await rpc(lookup, { query: "ومحورها إثبات وحدانية الله" })).result.structuredContent.results;
  const hit = matches.find((r: {surah: number}) => r.surah === 112);
  expect(hit.url).toMatch(/\/quran\/112\/introduction$/);
  expect(hit.excerpt).not.toContain("<mark>");
  const read = async (offset: number, limit: number) =>
    (await rpc(lookup, { surah: 112, offset, limit })).result.structuredContent;
  const first = await read(0, 100);
  expect(first).toMatchObject({ url: hit.url, ayahs: 4, words: 15, revelation_order: 22, next_offset: 100 });
  const second = await read(first.next_offset, 100);
  expect(first.introduction_arabic + second.introduction_arabic).toEqual((await read(0, 200)).introduction_arabic);
  expect((await rpc(lookup, {surah: 115})).error.code).toBe(-32602);
  for (const args of [{}, {query: ""}, {query: " "}, {query: "Yusuf", surah: 12}, {query: "Yusuf", limit: 26}])
    expect((await rpc(lookup, args)).error.code).toBe(-32602);
});
