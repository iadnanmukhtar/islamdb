import { expect, test } from "@playwright/test";
import { bookCredits, contributors } from "../src/features/library/content-sources";
import { sourceSections } from "../src/features/library/credit-sections";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1240]) {
  test("Credits navigation and book attribution at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 });
    await page.goto("/books?tafsir");
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    const collections = page.getByRole("navigation", { name: "Book collections" });
    if (width < 992) await expect(collections.locator("summary")).toContainText("Tafsir");
    else await expect(collections.getByRole("link", { name: "Tafsir", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Book details: .*Muharrar/ }).first().click();
    const dialog = page.locator(".book-catalog-dialog");
    const credit = dialog.locator(".book-credits");
    await expect(credit).toHaveText("Arabic text from Dorar al-Saniyyah · All credits");
    await expect(credit.getByText("Dorar al-Saniyyah")).toHaveAttribute("href", "https://dorar.net/tafseer");
    await credit.getByText("All credits").click();
    await expect(page).toHaveURL(/\/credits$/);
    await expect(page.getByRole("heading", { name: "Sources and credits" })).toBeVisible();
    await expect(page.locator(".credit-section h2")).toHaveText([
      "Quran", "Hadith", "Adhkar and supplications", "History and Sirah", "Lessons, notes and indexes",
    ]);
    await expect(page.locator(".credit-entry h3")).toHaveText(sourceSections.flatMap(s => s.entries.map(e => e.title)));
    const owner = page.locator(".credit-entry").filter({ hasText: /Adnan Mukhtar|IslamDB/ });
    await expect(owner).toHaveCount(1);
    await expect(owner).toContainText("Adnan Mukhtar (IslamDB)");
    await expect(page.locator('footer a[href="/credits"]')).toHaveText("Credits");
    if (width < 992) {
      const topics = page.getByRole("navigation", { name: "Page sections" });
      await topics.locator("summary").click();
      await topics.getByRole("link", { name: "Hadith", exact: true }).click();
    } else
      await page.getByRole("complementary", { name: "Page topics" }).getByText("Hadith", { exact: true }).click();
    await expect(page.locator(".credit-section #hadith")).toBeInViewport();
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
      if (book.id != null) keys.add(book.id);
      if (book.alias) keys.add(book.alias);
      destinations.add(book.href);
    }
  }
  for (const [key, credits] of bookCredits) {
    expect(keys.has(key), String(key)).toBeTruthy();
    expect(new Set(credits.map(c => c.name)).size).toBe(credits.length);
  }
  for (const entry of sourceSections.flatMap(s => s.entries)) {
    for (const [, path] of entry.description.matchAll(/\]\((\/[^)]+)\)/g))
      expect(destinations.has(path), path).toBeTruthy();
  }
  const sitemap = await request.get("/sitemap-1.txt");
  expect(await sitemap.text()).toMatch(/\/credits$/m);
});

test("Content types link every contributor and keep separate roles for shared sources", async ({ page }) => {
  await page.goto("/credits");
  const content = page.locator(".help-content");
  const links = await content.locator("a").evaluateAll(nodes => nodes.map(a => [a.textContent, a.getAttribute("href")]));
  for (const contributor of Object.values(contributors)) {
    if ("url" in contributor) expect(links).toContainEqual([contributor.name, contributor.url]);
    else await expect(content).toContainText(contributor.name);
  }
  await expect(content.getByRole("link", { name: "Quranpedia’s surah data" })).toHaveAttribute("href", "https://quranpedia.net/dumps");
  await expect(content.getByRole("link", { name: "Quranpedia’s Qiraat data" })).toHaveAttribute("href", "https://quranpedia.net/dumps");
  const dorar = content.locator(".credit-entry").filter({ hasText: "Dorar al-Saniyyah" });
  await expect(dorar.locator("h3")).toHaveText(["Tafsir", "Commentary"]);
});

test("Short final sections keep the selected topic at the bottom of the page", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 1000 });
  await page.goto("/credits");
  const rail = page.getByRole("navigation", { name: "Page topics" });
  for (const id of ["history", "contributors", "history"]) {
    const link = rail.locator(`a[href="#${id}"]`);
    await link.click();
    await expect(page.locator("#" + id)).toBeInViewport();
    await expect(link).toHaveAttribute("aria-current", "location");
  }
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
