import { expect, test } from "@playwright/test";

test("short ayah and range links redirect directly to Quran Study", async ({ request }) => {
  for (const prefix of ["/", "/quran/"]) {
    for (const ref of ["6:125", "6:125-127"]) {
      const response = await request.get(prefix + ref + "?lang=en", { maxRedirects: 0 });
      expect(response.status()).toBe(301);
      const target = new URL(response.headers().location);
      expect(target.pathname + target.search).toBe("/quran:" + ref + "?lang=en");
    }
  }
});
