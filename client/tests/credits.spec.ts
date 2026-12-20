import { expect, test } from "@playwright/test";
import { bookCredits, sourceSections } from "../src/features/library/content-sources";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1240]) {
  test("Credits navigation and book attribution at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await page.goto("/books?tafsir");
    await expect(page.locator('select[aria-label="Book collection"]')).toBeEnabled();
    await page.getByRole("button", { name: /Book details: .*Muharrar/ }).first().click();
    const dialog = page.locator(".book-catalog-dialog");
    const credit = dialog.locator(".book-credits");
    await expect(credit).toHaveText("Arabic text from Dorar al-Saniyyah · All credits");
    await expect(credit.getByText("Dorar al-Saniyyah")).toHaveAttribute("href", "https://dorar.net/tafseer");
    await credit.getByText("All credits").click();
    await expect(page).toHaveURL(/\/credits$/);
    await expect(page.getByRole("heading", { name: "Sources and credits" })).toBeVisible();
    await expect(page.locator(".credit-entry")).toHaveCount(sourceSections.flatMap(s => s.contributors).length);
    const owner = page.locator(".credit-entry h3").filter({ hasText: /Adnan Mukhtar|IslamDB/ });
    await expect(owner).toHaveText(["Adnan Mukhtar (IslamDB)"]);
    await expect(page.locator('footer a[href="/credits"]')).toHaveText("Credits");
    if (width < 992)
      await page.getByRole("combobox", { name: "Page topic" }).selectOption("quran-study");
    else
      await page.getByRole("complementary", { name: "Page topics" }).getByText("Quran study").click();
    await expect(page.locator("#quran-study")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator(".credit-entry").getByText("al-Tafsir al-Muharrar").click();
    await page.locator("#toc-details-toggle").click();
    await expect(page.locator("#book-details .book-credits")).toHaveText("Arabic text from Dorar al-Saniyyah · All credits");
  });
}

test("Every credited key is in the catalog and book links resolve to reader paths", async ({request}) => {
  const keys = new Set<string | number>();
  const destinations = new Set<string>(["/quran/1/1", "/quran/page/1", "/quran/2/3", "/bukhari:19", "/books?translation"]);
  for (const name of ["tafsir", "translation", "hadith", "sharh", "history", "mushaf"]) {
    const catalog = await request.get("/api/v1/catalog/" + name);
    expect(catalog.ok()).toBeTruthy();
    for (const book of (await catalog.json()).books) {
      keys.add(book.id ?? book.alias);
      destinations.add(book.href);
    }
  }
  for (const [key, credits] of bookCredits) {
    expect(keys.has(key), String(key)).toBeTruthy();
    expect(new Set(credits.map(c => c.name)).size).toBe(credits.length);
  }
  for (const source of sourceSections.flatMap(s => s.contributors)) {
    for (const [, path] of source.description.matchAll(/\]\((\/[^)]+)\)/g))
      expect(destinations.has(path), path).toBeTruthy();
  }
  const sitemap = await request.get("/sitemap-1.txt");
  expect(await sitemap.text()).toMatch(/\/credits$/m);
});

test("Primary and supplementary material have separate credits", async ({page}) => {
  await page.goto("/ibnkhuzaymah");
  const source = page.locator("#book-details .book-credits");
  await expect(source.getByText("HDITH")).toHaveAttribute("href", "https://hdith.com/encyclopedia/book/b-11");
  await page.goto("/bukhari");
  await expect(source).toContainText("Chapter headings from Sunnah.com");
  await expect(source).toContainText("Hadith metadata from HDITH");
  await page.goto("/quran/tafsir/tabari");
  await expect(source).toContainText("Digital source under review");
  await page.goto("/sharh/sharh-hisn");
  await expect(source.getByText("Shamela")).toHaveAttribute("href", "https://shamela.ws/book/96495");
});
