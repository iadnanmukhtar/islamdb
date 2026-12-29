import { expect, test } from "@playwright/test";

test("both reader hosts exclude backend paths and retain public assets", async ({request}) => {
  for (const host of ["hadithunlocked.com", "quran.islamunlocked.com"]) {
    const headers = { Host: host };
    const response = await request.get("/robots.txt", { headers });
    expect(response.status()).toBe(200);
    const rules = (await response.text()).split("User-agent: GPTBot")[0].split("\n");
    for (const path of ["/api/", "/quran/api/", "/api?", "/quran/api?", "/reader/", "/pages/",
      "/catalog/", "/comments/", "/likes/", "/books/*/canonical-toc/", "/mcp$", "/mcp?", "/mcp/"])
      expect(rules).toContain("Disallow: " + path);
    for (const path of ["/mcp", "/books", "/community", "/_build"])
      expect(rules).not.toContain("Disallow: " + path);
    expect(rules.join("\n")).not.toMatch(/Allow: \/\*[?&](json|md)/);
    for (const prefix of ["/api/v1/", "/quran/api/v1/"])
      for (const asset of ["books/*/download.json$", "books/*/download.epub$", "community/media/", "community/profile-photo/"])
        expect(rules).toContain("Allow: " + prefix + asset);
    for (const path of ["/api/v1/health", "/quran/api/v1/health", "/mcp-server/schema.json"]) {
      const result = await request.get(path, { headers, maxRedirects: 0 });
      expect(result.status(), path).toBe(200);
      expect(result.headers()["x-robots-tag"], path).toContain("noindex");
    }
  }
});

test("legacy Community images use the media endpoint even for image requests", async ({request}) => {
  const path = "/community/media/4cfff956a53d06636576d261b551eadc?size=small";
  const response = await request.get(path, { headers: {"Sec-Fetch-Dest": "image"}, maxRedirects: 0 });
  expect(response.status()).toBe(302);
  expect(response.headers().location).toBe(new URL("/api/v1" + path, response.url()).href);
});
