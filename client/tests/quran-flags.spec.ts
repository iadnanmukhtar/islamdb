import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

for (const mobile of [false, true]) {
  test.describe(mobile ? "touch" : "desktop", () => {
    test.use({ hasTouch: mobile, viewport: { width: mobile ? 390 : 1050, height: 940 } });
    test("word and ayah flags persist independently through Practice", async ({ page }) => {
      await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
      await openMushafPage(page, "/quran/page/1");
      const word = page.locator('[data-flag-ref="1:2:3"]').first();
      const marker = page.locator('.ayah-marker').nth(1);
      if (mobile) await word.tap();
      else await word.hover();
      const flag = page.getByRole("button", { name: "Flag word", exact: true });
      if (mobile) await flag.tap();
      else await flag.click();
      await expect(word).toHaveAttribute("data-flagged", "true");
      await expect(page.locator(".quran-mushaf-word[data-flagged]")).toHaveCount(1);
      await marker.click();
      await page.getByRole("menuitem", { name: "Flag ayah", exact: true }).click();
      await expect(marker.locator("[data-flagged]")).toHaveCount(1);
      await openMushafPage(page, "/quran/page/1?memorize");
      await expect(word).toHaveAttribute("data-flagged", "true");
      await expect(page.locator('[aria-label="Toggle ayah 1:2"]').first()).toHaveAttribute("data-flagged", "true");
      await expect(word).toHaveCSS("color", "rgba(0, 0, 0, 0)");
      await word.click();
      await page.getByRole("button", { name: "Unflag word" }).click();
      await expect(word).not.toHaveAttribute("data-flagged");
      await openMushafPage(page, "/quran/page/1");
      await marker.click();
      await page.getByRole("menuitem", { name: "Unflag ayah" }).click();
      await expect(marker.locator("[data-flagged]")).toHaveCount(0);
    });
  });
}
