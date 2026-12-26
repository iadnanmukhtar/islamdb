import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

for (const width of [1320, 390]) {
  test(`Abrogation loads inside Ayah Study at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/ayah-study/2/234/abrogation", async route => {
      await pending;
      await route.continue();
    });
    await openMushafPage(page, "/quran:2:234");
    const tab = page.getByRole("tab", { name: "Abrogation" }).first();
    await expect(tab).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await tab.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const top = () => tab.evaluate(el => el.getBoundingClientRect().top);
    const before = await top();
    const bar = page.getByRole("tablist", { name: "Ayah study" }).first();
    if (width === 1320) {
      const rows = await bar.getByRole("tab").evaluateAll(tabs => tabs.map(t => t.getBoundingClientRect().top));
      expect(new Set(rows).size).toBe(1);
    } else {
      const bounds = (await bar.boundingBox())!;
      const last = (await tab.boundingBox())!;
      expect(last.width).toBeLessThan(bounds.width / 2);
      expect(Math.abs(last.x + last.width / 2 - bounds.x - bounds.width / 2)).toBeLessThan(1);
    }
    try {
      await tab.click();
      await expect(page.getByText("Loading abrogation…")).toBeVisible();
      expect(Math.abs(await top() - before)).toBeLessThan(2);
    } finally {
      release();
    }
    const section = page.locator('[data-study-entry="abrogation_2_234"]');
    const content = section.locator(".ayah-abrogation");
    await expect(content).toBeVisible();
    await expect(content).toHaveCSS("display", "block");
    await expect(content).toHaveCSS("padding", "14px 12px");
    expect(Math.abs(await top() - before)).toBeLessThan(2);
    await section.locator("summary").click();
    await expect(content).toBeHidden();
  });
}
