import { expect, test, type Page } from "@playwright/test";

async function selectContentsTab(page: Page, mode: string) {
  const tab = page.locator("#toc-tab-" + mode);
  // Server-rendered tabs are visible before their click handlers hydrate.
  await expect(async () => {
    await tab.click();
    expect(await tab.getAttribute("aria-selected")).toBe("true");
  }).toPass({timeout: 5000});
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("Tafsir contents preserve authored ranges, sparse coverage and introductions", async ({ page }) => {
  await page.goto("/quran/tafsir/baghawi");
  await expect(page.getByRole("link", { name: "Start reading" })).toHaveAttribute("href", "/quran/tafsir/baghawi/quran:1:1-7");
  await expect(page.locator("#toc-juz tr").nth(1).getByText("al-Baqarah")).toHaveAttribute("href", "/quran/tafsir/baghawi/quran:2:138-143");
  await page.goto("/quran/tafsir/easy-tajwid?view=surahs");
  await expect(page.locator("#toc-surahs tr.chapter")).toHaveCount(4);
  await expect(page.locator("#toc-surahs tr.chapter").first()).toContainText("Surah 111");
  await selectContentsTab(page, "manzils");
  await expect(page.locator("#toc-manzils tr")).toHaveCount(1);
  await page.goto("/quran/tafsir/mokhtasar?toc=surahs");
  await expect(page.locator("#toc-surahs tr").first().getByText("Introduction", { exact: true })).toHaveAttribute("href", "/quran/tafsir/mokhtasar/introduction");
});

for (const route of ["/quran", "/quran/tafsir/baghawi"]) {
  for (const width of [390, 1440]) {
    test(`Contents type sizes match across views on ${route} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      const size = (selector: string) => page.locator(selector).first().evaluate(el => getComputedStyle(el).fontSize);
      const reference = await size("#toc-juz td:first-child a");
      const english = await size("#toc-juz td:nth-child(2) a");
      const arabic = await size("#toc-juz td[lang=ar] a");
      for (const mode of ["manzils", "surahs"]) {
        await selectContentsTab(page, mode);
        expect(await size(`#toc-${mode} .chapter td:nth-child(2) a`)).toBe(english);
        expect(await size(`#toc-${mode} .chapter td[lang=ar] a`)).toBe(arabic);
      }
      await page.getByRole("button", { name: "Show sections for Surah 1", exact: true }).click();
      expect(await size("#toc-surahs .toc-section-row td:first-child")).toBe(reference);
      expect(await size("#toc-surahs .toc-section-row td:nth-child(2) a")).toBe(english);
      expect(await size("#toc-surahs .toc-subsection-row td:nth-child(2) a")).toBe(english);
    });
  }
}

test("legacy book and Tafsir shortcuts resolve to the intended reader", async ({ page, request }) => {
  const base = "/quran/tafsir/baghawi";
  for (const [shortcut, target] of [
    ["/en-khattab?view=surahs", "/quran/en-khattab?view=surahs"],
    ["/mukhtalif-ibnqutaybah", "/sharh/mukhtalif-ibnqutaybah"],
    [base + "/2/1/1", base + "/2/1"],
    [base + "/juz/2", base + "/quran:2:138-143?ayah=2%3A142"],
    [base + "/2/1/1?view=surahs", base + "/2/1?view=surahs"],
  ]) {
    const response = await request.get(shortcut, {maxRedirects: 0});
    expect(response.status()).toBe(302);
    const location = new URL(response.headers().location, response.url());
    expect(location.pathname + location.search).toBe(target);
  }
  expect((await request.get(base + "/2/1/9999", {maxRedirects: 0})).status()).toBe(404);
  await page.goto(base);
  await page.locator('#toc-juz a[href="' + base + '/juz/2"]').first().click();
  await expect(page).toHaveURL(/\/baghawi\/quran:2:138-143\?ayah=2%3A142$/);
  await expect(page.locator("h1")).toContainText("138");
});
