import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const [path, width] of [
  ["/quran", 1320],
  ["/quran/en-saheeh-intl", 390],
  ["/quran/tafsir/saadi", 360],
] as const) {
  test("Quran introduction articles from " + path, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(path);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    const toc = page.locator("#toc-intros");
    await page.getByRole("tab", { name: width < 992 ? "Intros" : "Surah Intros", exact: true }).click();
    await expect(toc.locator("tr")).toHaveCount(114);
    const icons = toc.locator(".quran-revelation-icon");
    await expect(icons).toHaveCount(114);
    await expect(icons.first()).toHaveAccessibleName("Makki");
    await expect(icons.nth(1)).toHaveAccessibleName("Madani");
    await expect(toc.locator(".toc-expand-btn")).toHaveCount(0);
    const links = await toc.locator("a").evaluateAll(nodes => nodes.map(a => a.getAttribute("href")));
    expect(links).toEqual(Array.from({ length: 114 }, (_, i) => Array(2).fill("/quran/" + (i + 1) + "/introduction")).flat());
    await toc.locator("a").nth(1).click();
    await expect(page).toHaveURL("/quran/1/introduction");
    await expect(page.locator(".book-introduction article")).toHaveCount(1);
    await expect(page.locator(".chapter-heading-title")).toHaveText(["Introduction", "المقدمة"]);
    await expect(page.locator("article .passage-heading h2").first()).toContainText("1. al-Fātiḥah");
    await expect(page.locator("article h2").getByRole("link", { name: "Study", exact: true })).toHaveAttribute("href", "/quran/1/1");
    await expect(page.locator("article .passage-columns")).toContainText("أسماء السورة وسبب التسمية");
    await expect(page.locator('article a[href*="e-quran.com"]')).toHaveCount(0);
    await page.goBack();
    await expect(toc.locator("tr")).toHaveCount(114);
  });
}

test("Quran introduction chapter and numbered articles use the book reader", async ({ page }) => {
  await page.goto("/quran/introduction");
  await expect(page.locator(".book-introduction article").nth(1)).toHaveAttribute("data-article-url", "/quran/2/introduction");
  await page.locator("aside.chapter-rail nav a").nth(1).click();
  await expect(page).toHaveURL("/quran/2/introduction");
  await expect(page.locator("article")).toHaveCount(1);
  await expect(page.locator('aside.chapter-rail nav a[href^="/quran/"][href$="/introduction"]')).toHaveCount(114);
  await expect(page.locator(".reading-dock [rel=prev]")).toHaveAttribute("href", "/quran/1/introduction");
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL("/quran/1/introduction");
});

test("Quran contents tabs fit on one row on narrow phones and restore full labels on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/quran");
  const tabs = page.locator("#quran-toc-view-tabs");
  const buttons = tabs.getByRole("tab");
  await expect(buttons).toHaveText(["Juz", "Surahs", "Manzils", "Intros"], { useInnerText: true });
  await page.evaluate(() => document.fonts.ready);
  expect(await buttons.evaluateAll(items => new Set(items.map(item => item.getBoundingClientRect().top)).size)).toBe(1);
  expect(await tabs.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(buttons).toHaveText(["Juz/Siparas", "Surahs", "Manzils", "Surah Intros"], { useInnerText: true });
});

test("Surah Intros switches in place with the other contents tabs", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 850 });
  await page.goto("/quran");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.evaluate(() => document.fonts.ready);
  const tabs = page.locator("#quran-toc-view-tabs");
  await tabs.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().top - 165, behavior: "instant" }));
  const start = await page.evaluate(() => scrollY);
  expect(start).toBeGreaterThan(0);
  const requests: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/api/v1/pages/quran") requests.push(request.url());
  });
  for (const mode of ["surahs", "manzils", "juz", "intros", "surahs", "intros"]) {
    await page.locator("#toc-tab-" + mode).click();
    await expect(page.locator("#toc-" + mode + " tr").first()).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(start);
  }
  expect(requests).toEqual([]);
});

test("Study opens the surah belonging to each introduction article", async ({ page }) => {
  await page.goto("/quran/introduction");
  const study = page.locator("article .passage-heading").getByRole("link", { name: "Study", exact: true });
  await expect(study.first()).toHaveAttribute("href", "/quran/1/1");
  await expect(study.nth(1)).toHaveAttribute("href", "/quran/2/1");
  await study.nth(1).click();
  await expect(page).toHaveURL("/quran/2/1");
  await expect(page.getByRole("button", { name: "Choose surah: al-Baqarah" })).toBeVisible();
  await page.goto("/hisn/introduction/1");
  await expect(page.locator("article .passage-heading")).toBeVisible();
  await expect(study).toHaveCount(0);
});

test("Surah brief and thematic outline follow the current article", async ({ page }) => {
  for (const [surah, width, values, ref] of [
    [112, 1280, ["Makki", "4", "15", "22"], "112:1-4"],
    [12, 390, ["Makki", "111", "1,794", "53"], "12:59-98"],
  ] as const) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/quran/" + surah + "/introduction");
    const article = page.locator("#article-" + surah);
    const cells = article.locator(".surah-brief dd");
    await expect(cells).toHaveText([...values]);
    const rows = await cells.evaluateAll(items => new Set(items.map(el => el.getBoundingClientRect().top)).size);
    expect(rows).toBe(width < 540 ? 2 : 1);
    await expect(article.locator('section[lang="ar"] h3').first()).toContainText("نبذة عن السورة");
    await expect(article.locator('a[href*="quranpedia.net"], a[href*="e-quran.com"]')).toHaveCount(0);
    await expect(article.locator(".notebook-subtext").filter({hasText: /المصحف الإلكتروني|الموسوعة القرآنية|Quranpedia|e-Quran/i})).toHaveCount(0);
    await expect(article.locator('section[lang="ar"] a[href="/quran:' + ref + '"]')).toHaveCount(1);
  }
});

for (const tab of ["juz", "manzils", "surahs"]) {
  test(`${tab} starts with a collapsed Surah Introductions chapter`, async ({ page }) => {
    await page.goto("/quran");
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.locator("#toc-tab-" + tab).click();
    const table = page.locator("#toc-" + tab);
    await expect(table.locator('[data-chapter="introduction"]')).toHaveCount(1);
    const chapter = table.locator("tr").first();
    await expect(chapter).toContainText("Surah Introductions");
    await expect(chapter.locator("button").first()).toHaveAttribute("aria-expanded", "false");
    await chapter.locator("button").first().click();
    await expect(table.locator(".toc-section-row")).toHaveCount(114);
    for (const name of ["Makki", "Madani"]) {
      await expect(table.getByRole("img", { name }).first()).toHaveCSS("mask-image", new RegExp(name.toLowerCase() + "-outline.svg"));
    }
    await table.locator('a[href="/quran/2/introduction"]').first().click();
    await expect(page.locator("#article-2 .surah-brief")).toBeVisible();
  });
}

test("Legacy introduction links retain query parameters", async ({ page }) => {
  await page.goto("/quran/introduction/112?lang=ar");
  await expect(page).toHaveURL("/quran/112/introduction?lang=ar");
  await expect(page.locator("#article-112")).toBeVisible();
});
