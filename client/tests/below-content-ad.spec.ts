import { expect, test } from "@playwright/test";

test("Quran banner fits the reader and hadith pages have no manual slot", async ({ page }) => {
  await page.route("**/adsbygoogle.js*", route => route.fulfill({ contentType: "application/javascript", body: "" }));
  await page.goto("/quran/1/1", { waitUntil: "domcontentloaded" });
  const banner = page.locator("#below-content-ad ins.adsbygoogle");
  for (const [width, w, h] of [[320, 300, 50], [390, 320, 50], [768, 468, 60], [1280, 728, 90]]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(banner).toHaveCSS("width", w + "px");
    await expect(banner).toHaveCSS("height", h + "px");
    await expect(banner).not.toHaveAttribute("data-ad-format", "auto");
  }
  await page.goto("/bukhari:1");
  await expect(page.locator("head script[src*='adsbygoogle.js']")).toHaveCount(1);
  await expect(banner).toHaveCount(0);
});
