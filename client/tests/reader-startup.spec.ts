import { expect, test } from "@playwright/test";

for (const { width, path, reduced } of [
  { width: 390, path: "/bukhari:1", reduced: true },
  { width: 1280, path: "/bukhari/2/3", reduced: false },
]) {
  test(`the server-rendered passage stays in place during startup at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 830 });
    await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    let start!: () => void;
    const gate = new Promise<void>(resolve => { start = resolve; });
    await page.route("**/_build/**", async route => {
      if (route.request().resourceType() === "script") await gate;
      await route.continue();
    });
    try {
      await page.goto(path, { waitUntil: "commit" });
      const nav = page.locator(".reader-section-nav");
      const main = page.locator("main");
      const progress = page.locator(".page-load-progress");
      await expect(main).toBeVisible();
      await expect(nav).toHaveCSS("height", "45px");
      await expect(progress).toHaveCSS("animation-delay", "0.18s");
      await expect(progress).toBeVisible();
      expect(await progress.evaluate(el => getComputedStyle(el, "::before").animationName))
        .toBe(reduced ? "none" : "page-load-travel");
      const original = await main.elementHandle();
      const top = await main.evaluate(el => el.getBoundingClientRect().top);
      start();
      await expect(progress).toBeHidden();
      expect(await main.evaluate((el, initial) => el === initial, original)).toBe(true);
      expect(await main.evaluate(el => el.getBoundingClientRect().top)).toBe(top);
    } finally {
      start();
    }
  });
}
