import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("Tafsir contents preserve authored ranges, sparse coverage and introductions", async ({ page }) => {
  await page.goto("/quran/tafsir/baghawi");
  await expect(page.getByRole("link", { name: "Start reading" })).toHaveAttribute("href", "/quran/tafsir/baghawi/quran:1:1-7");
  await expect(page.locator("#toc-juz tr").nth(1).getByText("al-Baqarah")).toHaveAttribute("href", "/quran/tafsir/baghawi/quran:2:138-143");
  await page.goto("/quran/tafsir/mokhtasar?toc=surahs");
  await expect(page.locator("#toc-surahs tr").first().getByText("Introduction", { exact: true })).toHaveAttribute("href", "/quran/tafsir/mokhtasar/introduction");
});

const book = "/quran/tafsir/easy-tajwid";
const introduction = book + "/introduction";

for (const slug of ["mokhtasar", "unal", "dawat", "ishraq", "yusuf-ali"]) {
  test(`${slug} links the authored introduction to its opening invocation`, async ({ page }) => {
    const base = "/quran/tafsir/" + slug;
    const invocation = base + "/quran:1:0";
    const first = base + "/quran:1:" + (["dawat", "ishraq"].includes(slug) ? "1-7" : "1");
    await page.goto(base + "/introduction");
    const reader = page.locator("main.book-introduction");
    await expect(reader).not.toHaveAttribute("data-tafsir-navigation");
    await expect(reader.getByRole("link", { name: "Add to notebook" })).toHaveAttribute("href", "/notebook?cite=" + encodeURIComponent(base + "/introduction"));
    await expect(reader.getByRole("link", { name: "Invocation", exact: true })).toHaveAttribute("href", invocation);
    await expect(page.locator(".reading-dock a[rel=next]")).toHaveAttribute("href", invocation);
    const next = reader.locator("[data-reader-next]");
    await expect(next).toHaveAttribute("href", invocation);
    await next.click();
    await expect(page).toHaveURL(invocation);
    await expect(page.locator(".reading-dock a[rel=prev]")).toHaveAttribute("href", base + "/introduction");
    await expect(page.locator(".reading-dock a[rel=next]")).toHaveAttribute("href", first);
  });
}

test("Easy Tajwid opens its introduction as a book article before the first lesson", async ({ page }) => {
  await page.goto(book);
  await page.locator("#toc-surahs tr").first().getByRole("link", { name: "Introduction", exact: true }).click();
  await expect(page).toHaveURL(introduction);
  const reader = page.locator("main.book-introduction");
  await expect(reader.getByLabel("Breadcrumb").getByRole("link")).toHaveAttribute("href", book);
  const article = reader.locator("article");
  await expect(article.getByRole("heading", { name: "1. Introduction", exact: true })).toBeVisible();
  await expect(article.getByRole("heading", { name: "A Different Approach to Learning Tajwīd" })).toBeVisible();
  await expect(article).toContainText("All praise is due to Allah");
  await expect(article).toContainText("Adnan Mukhtar");
  await expect(article).not.toContainText("Types of Hamzah");
  const next = reader.locator("[data-reader-next]");
  await expect(next).toHaveAttribute("href", book + "/quran:114:1");
  await expect(page.locator(".reading-dock a[rel=next]")).toHaveAttribute("href", book + "/quran:114:1");
  await expect(reader.locator('[aria-label="Introduction headings"] a').last()).toHaveAttribute("href", book + "/quran:114:1");
  await next.click();
  await expect(page).toHaveURL(book + "/quran:114:1");
  await expect(page.locator(".tafsir-passage").first()).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(reader.locator("article")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(book + "/quran:114:1");
});

for (const width of [390, 1440]) {
  test(`Easy Tajwid opens on covered surahs in descending order at ${width}px`, async ({ page, request }) => {
    const { book: work, ranges } = await (await request.get("/api/v1/pages" + book)).json();
    expect(work.surah_dir).toBe(1);
    const chapters = Object.keys(ranges).map(Number).sort((a, b) => b - a);
    const links = chapters.map(n => {
      const [from, to] = ranges[n][0];
      return book + "/quran:" + n + ":" + from + (to > from ? "-" + to : "");
    });
    const hrefs = (selector: string) => page.locator(selector).evaluateAll(rows => rows.map(a => a.getAttribute("href")));
    await page.setViewportSize({ width, height: 900 });
    await page.goto(book);
    await expect(page.locator("#toc-details-toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("link", { name: "Start reading" })).toHaveAttribute("href", book + "/quran:114:1");
    await expect(page.locator("#toc-tab-surahs")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#toc-surahs tr").first().getByText("Introduction", { exact: true })).toHaveAttribute("href", introduction);
    await expect(page.locator('#toc-surahs tr[data-chapter="introduction"]')).toHaveCount(1);
    await expect(page.locator('#toc-surahs tr[data-chapter]:not([data-chapter="introduction"])')).toHaveCount(chapters.length);
    expect(await hrefs("#toc-surahs .quran-juz-surah-link a")).toEqual(links);
    expect(await hrefs(".quran-toc-rail nav a")).toEqual([introduction, ...links]);
    await page.getByRole("button", { name: "Show sections for Surah 114" }).click();
    await expect(page.locator(".toc-section-row a").first()).toHaveAttribute("href", links[0]);
    for (const tab of ["juz", "manzils"]) {
      await page.locator("#toc-tab-" + tab).click();
      const row = "#toc-" + tab + " tr.chapter:first-child";
      await expect(page.locator(row + " td:first-child a")).toHaveAttribute("href", links[0]);
      const firstSurah = tab === "juz" ? 78 : 50;
      expect(await hrefs(row + " .quran-juz-surah-link a")).toEqual(links.filter((_, i) => chapters[i] >= firstSurah));
    }
    await page.goto(book + "?view=juz");
    await expect(page.locator("#toc-tab-juz")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#toc-details-toggle")).toHaveAttribute("aria-expanded", "false");
    await page.getByRole("link", { name: "Start reading" }).click();
    await expect(page).toHaveURL(links[0]);
    await expect(page.locator(".quran-basmalah-translation")).toBeVisible();
  });
}

for (const route of ["/quran", "/quran/tafsir/baghawi"]) {
  for (const width of [390, 1440]) {
    test(`Contents type sizes match across views on ${route} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      await page.waitForFunction(() => !document.documentElement.hasAttribute("data-reader-starting"));
      const size = (selector: string) => page.locator(selector).first().evaluate(el => getComputedStyle(el).fontSize);
      const reference = await size("#toc-juz td:first-child a");
      const english = await size("#toc-juz td:nth-child(2) a");
      const arabic = await size("#toc-juz td[lang=ar] a");
      for (const mode of ["manzils", "surahs"]) {
        await page.locator("#toc-tab-" + mode).click();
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
