import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const [path, article, title, width] of [
  ["/hisn", 2, "Virtue of Remembering", 1366],
  ["/sharh/sharh-hisn", 11, "Virtue of Remembering", 390],
  ["/quran/tafsir/easy-tajwid", 1, "Introduction", 390],
  ["/quran/yusuf-ali?toc=surahs", 1, "Preface", 1366],
] as const) {
  test(path + " restores the introduction chapter and filtered article after Back", async ({ page }) => {
    await page.setViewportSize({width, height:850});
    await page.goto(path);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    const base = path.split("?")[0] + "/introduction";
    const toggle = page.locator('tr[data-chapter="introduction"] .toc-expand-btn');
    const link = page.locator('table.ux-toc-table td[lang=en] a[href="' + base + "/" + article + '"]');
    const search = page.locator('main .ux-rail-search input:visible');
    const current = page.locator('aside.book-heading-rail nav a[aria-current="location"]');
    await expect(current).toHaveAttribute("href", base);
    await toggle.click();
    await link.click();
    await expect(page).toHaveURL(base + "/" + article);
    await page.goBack();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(link).toBeVisible();
    await toggle.click();
    await page.locator("main .ux-filter-trigger:visible").click();
    await search.fill(String(article));
    await expect(link).toBeVisible();
    await toggle.click();
    await expect(link).toHaveCount(0);
    await search.fill(title);
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(base + "/" + article);
    await page.goBack();
    await expect(search).toHaveValue(title);
    await expect(link).toBeVisible();
    await expect(current).toHaveAttribute("href", base);
    await search.clear();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
}

test("Hisn applies chapter title language controls to the introduction and its articles", async ({ page }) => {
  await page.goto("/hisn");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.getByRole("button", { name:"Show sections for Introduction" }).click();
  const titles = (lang: string) => page.locator('#toc td[lang=' + lang + ']:has(a[href^="/hisn/introduction"])');
  const languages = page.getByRole("group", { name:"Chapter title languages" });
  await languages.getByRole("button", { name:"Hide Arabic" }).click();
  await expect(titles("ar")).toHaveCount(0);
  await expect(titles("en")).toHaveCount(3);
  await expect(titles("en").last()).toHaveAttribute("colspan", "2");
  await languages.getByRole("button", { name:"Hide English" }).click();
  await expect(titles("en")).toHaveCount(0);
  await expect(titles("ar")).toHaveCount(3);
  await expect(titles("ar").last()).toHaveAttribute("colspan", "2");
});

test("the introduction and chapter zero expand and highlight independently", async ({ page }) => {
  await page.goto("/lulu-marjan");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const intro = page.locator('#toc tr[data-chapter="introduction"] .toc-expand-btn');
  const zero = page.locator('#toc tr[data-chapter="0"] .toc-expand-btn');
  const current = page.locator('aside.book-heading-rail nav a[aria-current="location"]');
  await intro.click();
  await expect(zero).toHaveAttribute("aria-expanded", "false");
  await zero.click();
  await expect(intro).toHaveAttribute("aria-expanded", "true");
  await expect(current).toHaveAttribute("href", "/lulu-marjan/introduction");
  await zero.evaluate(el => window.scrollBy({top:el.getBoundingClientRect().top - 130, behavior:"instant"}));
  await expect(current).toHaveAttribute("href", /^\/lulu-marjan\/0(\/|$)/);
  await page.evaluate(() => window.scrollTo({top:0, behavior:"instant"}));
  await expect(current).toHaveAttribute("href", "/lulu-marjan/introduction");
});
