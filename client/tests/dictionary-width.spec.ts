import { expect, test } from "@playwright/test";

// Headless Chrome normally hides the scrollbar that causes the width change.
test.use({
  launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
  viewport: { width: 1260, height: 880 },
});

for (const scroll of [0, 1500]) {
  test(`dictionary mini search stays in place from scroll position ${scroll}`, async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.goto("/quran/dictionary/وهن/verb");
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(top => window.scrollTo({ top, behavior: "instant" }), scroll);
    const field = page.locator(".dictionary-search:visible");
    const input = field.getByRole("searchbox");
    const bounds = () => field.evaluate(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { body: document.body.offsetWidth, x, y, width, height };
    });
    await input.focus();
    const initial = await bounds();
    const rows = page.locator(".dictionary-result:visible");
    const footer = page.locator("footer:last-child").last();
    await input.fill("ص");
    await expect(rows).toHaveCount(40);
    await expect(rows.first()).toBeInViewport();
    expect(await bounds()).toEqual(initial);

    const { promise, resolve } = Promise.withResolvers<void>();
    await page.route("**/reader/quran/dictionary?*", async route => {
      await promise;
      await route.continue();
    });
    const pending = page.waitForRequest("**/reader/quran/dictionary?*");
    try {
      await input.fill("صراط");
      await pending;
      await expect(footer).not.toBeInViewport();
      expect(await bounds()).toEqual(initial);
    } finally {
      resolve();
    }
    await expect(rows).toHaveCount(5);
    await expect(footer).not.toBeInViewport();
    expect(await bounds()).toEqual(initial);
    await input.fill("صراطش");
    await expect(page.getByText("No matching words.")).toBeVisible();
    await expect(footer).not.toBeInViewport();
    expect(await bounds()).toEqual(initial);
    await input.clear();
    await expect(page.locator("#dictionary-meaning")).toBeVisible();
    expect(await bounds()).toEqual(initial);
    await expect(input).toBeFocused();
  });
}
