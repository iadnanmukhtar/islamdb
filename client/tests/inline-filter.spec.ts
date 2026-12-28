import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const path of ["/quran/en-saheeh-intl", "/quran/tafsir/saadi"]) {
  test("inline filter overlays the selected contents view at 320px on " + path, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 850 });
    await page.goto(path);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.evaluate(() => document.fonts.ready);
    const tabs = page.locator("#quran-toc-view-tabs");
    const tab = tabs.getByRole("tab", { name: "Surahs" });
    await tab.click();
    const trigger = page.getByRole("button", { name: "Search surahs" });
    const field = page.getByRole("searchbox", { name: "Search surahs" });
    const row = page.locator(".ux-inline-filter").filter({ has: tabs });
    const height = () => row.evaluate(el => el.offsetHeight);
    const before = await height();
    expect(before).toBe(44);
    const centers = await row.locator('[role="tab"], .ux-filter-trigger').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect().top + el.clientHeight / 2));
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(2);
    await expect(field).toBeHidden();
    await trigger.press("Enter");
    await expect(field).toBeFocused();
    await expect(tabs).toBeHidden();
    expect(await height()).toBe(before);
    await field.fill("baqarah");
    await expect(page.locator("#toc-surahs tr.chapter")).toHaveCount(1);
    await field.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#toc-surahs tr.chapter")).toHaveCount(114);
    expect(await height()).toBe(before);
  });
}

test("inline filter preserves the query across catalog layouts and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto("/books?hadith");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const name = "Search books in this collection";
  const trigger = page.getByRole("button", { name });
  const search = page.getByRole("searchbox", { name });
  await trigger.click();
  await expect(page.locator(".ux-filter-overlay:visible")).toHaveCSS("transition-duration", "0s");
  await page.getByRole("button", { name: "Close filter" }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await search.fill("nawawi");
  await page.setViewportSize({ width: 1280, height: 850 });
  await expect(search).toHaveValue("nawawi");
  await expect(page.getByRole("heading", { name: "Hadith books", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clear book filter" }).click();
  await expect(trigger).toBeFocused();
  await page.setViewportSize({ width: 390, height: 850 });
  await expect(trigger).toBeVisible();
  await expect(search).toBeHidden();
});
