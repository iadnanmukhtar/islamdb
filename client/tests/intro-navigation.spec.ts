import { expect, test } from "@playwright/test";

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const [base, count] of [["/hisn/introduction", 2], ["/sharh/sharh-hisn/introduction", 11]] as const) {
  test(`${base} keeps the menu, rail, arrows and article URL together`, async ({page}) => {
    await page.setViewportSize({ width: 1366, height: 820 });
    await page.goto(base);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.evaluate(() => document.fonts.ready);
    const breadcrumbs = page.locator(".chapter-breadcrumbs");
    for (const [lang, label] of [["en", "Introduction"], ["ar", "المقدمة"]]) {
      const title = page.locator(`.passage-section-heading .chapter-heading-title[lang="${lang}"] h2 a`).first();
      await expect(title).toHaveText(label);
      await expect(title).toHaveAttribute("href", base);
      await expect(breadcrumbs.locator(`[lang="${lang}"] a`).first()).toHaveAttribute("href", base);
    }
    const menu = page.getByRole("navigation", {name: "Book navigation"});
    const rail = page.locator("aside.chapter-rail");
    const articles = page.locator("article[data-article-url]");
    const active = rail.locator('a[aria-current="location"]');
    const dock = page.locator(".reading-dock");
    await expect(active).toHaveAttribute("href", base + "/1");
    await expect(dock.locator("[rel=next]")).toHaveAttribute("href", base + "/2");
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(base + "/2");
    await expect(active).toHaveAttribute("href", base + "/2");
    await expect(menu.locator("summary")).toContainText(await active.innerText());
    await expect(articles).toHaveCount(count);
    await dock.locator("[rel=prev]").click();
    await expect(page).toHaveURL(base + "/1");
    await expect(articles).toHaveCount(count);
    const second = page.locator("#article-2");
    await second.evaluate(el => window.scrollBy({top:el.getBoundingClientRect().top + 120,behavior:"instant"}));
    await expect(page).toHaveURL(base + "/2");
    const top = () => second.evaluate(el => el.getBoundingClientRect().top);
    const before = await top();
    await rail.locator(`a[href="${base}/1"]`).click();
    await expect(articles).toHaveCount(1);
    await page.goBack();
    await expect(page).toHaveURL(base + "/2");
    await expect.poll(async () => Math.abs(await top() - before)).toBeLessThan(2);
    await page.setViewportSize({width:390, height:844});
    await expect(rail).toBeHidden();
    await menu.locator("summary").click();
    await expect(menu.locator('tr[aria-current="location"] a').first()).toHaveAttribute("href", base + "/2");
    const links = menu.locator("td:not([lang]) a");
    await expect(links).toHaveCount(count);
    await links.first().click();
    await expect(page).toHaveURL(base + "/1");
    await expect(articles).toHaveCount(1);
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(base + "/2");
    await expect(second).toBeInViewport();
    await page.keyboard.press("ArrowLeft");
    await expect(page).toHaveURL(base + "/1");
  });

  test(`${base} footnotes and back references stay inside the full introduction`, async ({page}) => {
    await page.goto(base);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.evaluate(() => window.scrollTo({top: 500, behavior:"instant"}));
    await expect(page).toHaveURL(base + "/1");
    const articles = page.locator("article[data-article-url]");
    for (const selector of [".footnote-ref a", ".footnote-backref"]) {
      const link = articles.first().locator(selector).first();
      const hash = await link.getAttribute("href");
      await link.click();
      await expect(page).toHaveURL(base + "/1" + hash);
      await expect(page.locator(`[id="${hash!.slice(1)}"]`)).toBeInViewport();
      await expect(articles).toHaveCount(count);
    }
  });
}

for (const [base, last, firstChapter] of [
  ["/hisn/introduction", 2, "/hisn/1/1"],
  ["/sharh/sharh-hisn/introduction", 11, "/sharh/sharh-hisn/bukhari:6314"],
] as const) {
  test(`${base} follows landscape scrolling and links to the first readable passage`, async ({ page }) => {
    await page.setViewportSize({width: 844, height: 390});
    await page.goto(base);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(base + "/2");
    await page.locator("#article-" + last).evaluate(el => el.scrollIntoView({behavior:"instant"}));
    await expect(page).toHaveURL(base + "/" + last);
    await expect(page.locator(".reading-dock [rel=next]")).toHaveAttribute("href", firstChapter);
    await expect(page.locator("aside.chapter-rail [rel=next]")).toHaveAttribute("href", firstChapter);
    await page.goto(base + "/" + last);
    await expect(page.locator("[data-reader-next]")).toHaveAttribute("href", firstChapter);
    await page.locator(".reading-dock [rel=next]").click();
    await expect(page).toHaveURL(firstChapter);
    await expect(page.locator(".reading-dock [rel=prev]")).toHaveAttribute("href", base);
  });
}

test("the Introduction menu and rail stay below the Quran header", async ({page}) => {
  await page.goto("/quran/tafsir/easy-tajwid/introduction");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  for (const width of [390, 992, 1366]) {
    await page.setViewportSize({width, height:820});
    await page.evaluate(() => window.scrollTo({top: 450, behavior:"instant"}));
    await expect.poll(() => page.evaluate(() => {
      const bounds = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const bar = bounds(".reader-section-nav");
      const rail = bounds("aside.chapter-rail");
      return bar.top >= bounds(".unlocked-header").bottom - 1 && (!rail.width || rail.top >= bar.bottom);
    })).toBe(true);
  }
});

test("standalone introductions use book heading and compact body typography", async ({page}) => {
  await page.goto("/abudawud/introduction/1");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const article = page.locator("article[data-article-url]").first();
  for (const width of [390, 1280]) {
    await page.setViewportSize({width, height: 850});
    for (const scale of [1, 1.25]) {
      await article.evaluate((el, value) => el.style.setProperty("--chapter-font-scale", String(value)), scale);
      const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
      for (const lang of ["en", "ar"]) {
        const title = article.locator(lang === "ar" ? ".passage-heading h2[lang=ar]" : ".passage-heading h2:first-child");
        const column = article.locator(`section[lang=${lang}]`);
        const font = await title.evaluate(el => getComputedStyle(el).font);
        expect(await column.locator(".content-markdown h2").first().evaluate(el => getComputedStyle(el).font)).toBe(font);
        const size = await column.locator("p").first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
        expect(size).toBeCloseTo(rem * (lang === "ar" ? 1.1 : .75) * scale, 2);
      }
    }
  }
});
