import { expect, test } from "@playwright/test";

test("retired actions return Gone before host routing or reader lookup", async ({ request }) => {
  for (const path of ["/do", "/do/413168?cmd=tr", "/quran/do", "/quran/do/42/"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(410);
  }
  expect((await request.head("/do/42")).status()).toBe(410);
  expect((await request.post("/quran/do/42", { form: { cmd: "comment" } })).status()).toBe(410);
  for (const path of ["/do/sitemap_index.xml", "/do/42/extra", "/download"])
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).not.toBe(410);
});
