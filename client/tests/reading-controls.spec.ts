import { expect, test } from "@playwright/test";

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1280]) {
  test(`reading controls fade together without moving the page at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:740});
    await page.goto("/quran/2/1");
    const dock = page.locator(".reading-controls");
    await expect(dock.locator("[data-paging=next]")).toBeVisible();
    const bars = page.locator(".site-section-nav, .reader-section-nav:visible, .reading-controls");
    await expect(bars).toHaveCount(width === 390 ? 3 : 2);
    const state = await page.evaluate(async () => {
      const start = performance.now();
      do {
        window.scrollTo({top: Math.round(performance.now() - start) + 1, behavior: "instant"});
        await new Promise(requestAnimationFrame);
      } while (performance.now() - start < 320);
      return {top: scrollY, header: document.querySelector(".unlocked-mast")!.getBoundingClientRect().top};
    });
    expect(state.top).toBeGreaterThan(0);
    expect(state.header).toBe(0);
    expect(await bars.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).opacity)))
      .toEqual(Array(width === 390 ? 3 : 2).fill("0"));
    await expect(dock).toHaveCSS("opacity", "1");
    for (const bar of await bars.all()) await expect(bar).toHaveCSS("opacity", "1");
    expect(await page.evaluate(() => scrollY)).toBe(state.top);
  });
}

test("library, home and community pages omit the dock, individual books retain it", async ({page}) => {
  for (const path of ["/", "/quran", "/books", "/community", "/settings", "/help"]) {
    await page.goto(path);
    await expect(page.locator(".reading-controls")).toHaveCSS("display", "none");
  }
  await page.goto("/bukhari");
  await expect(page.locator(".reading-controls")).toBeVisible();
});

test("search shows the dock only when results have a paging destination", async ({page}) => {
  await page.route(/\/search\?.*view=results/, route => route.fulfill({
    json: {items: [], total: 8, previousOffset: 0, nextOffset: null},
  }));
  await page.goto("/?q=mercy&limit=invalid");
  const dock = page.locator(".reading-controls");
  await expect(dock).toBeHidden();
  await page.getByRole("button", {name: "Try again"}).click();
  await expect(dock.locator('[rel="prev"]')).toBeVisible();
  await expect(dock.locator('[rel="prev"]')).toHaveAttribute("href", /[?&]o=0/);
});
