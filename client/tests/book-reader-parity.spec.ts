import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1440]) {
  test(`history permalinks open their exact passage in the chapter stream at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/history/2/1?o=50");
    const selected = page.locator('.chapter-stream .hadith-record[id="475"]');
    const reference = selected.getByRole("link", {name:"history:475",exact:true});
    await reference.scrollIntoViewIfNeeded();
    await expect(selected.locator(".hadith-detail-link")).toHaveCount(0);
    const title = await selected.locator("h2").first().innerText();
    await reference.click();
    await expect(page).toHaveURL(/\/history:475$/);
    await expect(selected).toBeInViewport();
    await expect(selected.locator("h2").first()).toHaveText(title);
    await expect(page.locator(".hadith-source-record, .hadith-details")).toHaveCount(0);
    await expect(page.locator('.chapter-stream .hadith-record[id="474"]')).toHaveCount(1);
    await expect(page.locator('.chapter-stream .hadith-record[id="476"]')).toHaveCount(1);
    await page.goBack();
    await expect(page).toHaveURL(/\/history\/2\/1\?o=50$/);
    await expect(selected).toBeInViewport();
    await page.goForward();
    await expect(page).toHaveURL(/\/history:475$/);
    await expect(selected).toBeInViewport();
    await page.reload();
    await expect(selected).toBeInViewport();
    await expect(page).toHaveURL(/\/history:475$/);
  });
}

test("Hadith keeps its excerpt info links and numbered detail destination", async ({ page }) => {
  await page.goto("/bukhari/1/1");
  const first = page.locator('.hadith-record[id="1"]');
  const info = first.locator(".hadith-detail-link");
  await expect(info).toHaveCount(2);
  for (const link of await info.all()) await expect(link).toHaveAttribute("href", "/bukhari:1");
  await info.first().click();
  const detail = page.locator("#reading > .hadith-source-record");
  await expect(detail.getByRole("heading", { name: "The value of deeds is based on the intentions behind them" })).toBeVisible();
  await expect(detail.locator(".hadith-detail-link")).toHaveCount(0);
  await page.goBack();
  await expect(first).toBeInViewport();
});

test("the catalog chapter link includes Ibn Hisham’s opening passage before section one", async ({ page }) => {
  await page.goto("/books?history");
  await page.getByRole("searchbox", { name: "Search books in this collection" }).fill("hisham");
  await page.getByRole("button", { name: /Book details/ }).click();
  await page.getByRole("link", { name: "Open book" }).click();
  const chapter = page.locator('#toc tr[data-chapter="10"]');
  await chapter.getByRole("link", { name: /The beginning of the obligation of prayer/ }).click();
  await expect(page).toHaveURL(/\/ibnhisham\/10$/);
  const opening = page.locator('.chapter-stream article.hadith-record').first();
  await expect(opening).toHaveAttribute("id", "275");
  const reference = opening.getByRole("link", {name:"ibnhisham:275",exact:true});
  await reference.click();
  await expect(page).toHaveURL(/\/ibnhisham:275$/);
  await expect(page.locator('.chapter-stream article[id="275"]')).toBeInViewport();
});

test("direct entry to an English-only Sirah passage keeps only its available language", async ({ page }) => {
  await page.goto("/yqsirah:1");
  const record = page.locator('.chapter-stream .hadith-record[id="1"]');
  await expect(record.getByRole("heading", { name: "Introducing the Prophet ﷺ" })).toBeVisible();
  await expect(record.locator("section[lang=en]")).toBeVisible();
  await expect(record.locator("section[lang=ar]")).toHaveCount(0);
  await expect(record.getByRole("button", { name: /^(Show|Hide) (Arabic|English)$/ })).toHaveCount(0);
  await expect(record.locator(".hadith-detail-link")).toHaveCount(0);
});

test("a signed-in Sirah bookmark survives reload and belongs only to its passage", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "fixture", token: "fixture" })));
  let settings = { bookmarks: { hadiths: [] as number[] }, bookmarkMetadata: { hadiths: {} as Record<string, {url:string}> } };
  await page.route("**/api/v1/user-settings", route => {
    if (route.request().method() === "PUT") settings = route.request().postDataJSON().settings;
    return route.fulfill({json: {settings}});
  });
  await page.route("**/api/v1/likes/**", route => route.fulfill({json: {liked:false, likes:0}}));
  await page.route("**/api/v1/comments/**", route => route.fulfill({json: []}));
  await page.goto("/history:1");
  const bookmark = page.locator('.chapter-stream .hadith-record[id="1"]').getByRole("button", {name:"Bookmark this passage"});
  await bookmark.click();
  await expect(bookmark).toHaveAttribute("aria-pressed", "true");
  expect(settings.bookmarks.hadiths).toEqual([609139]);
  expect(settings.bookmarkMetadata.hadiths["609139"].url).toBe("/history:1");
  await page.reload();
  await bookmark.scrollIntoViewIfNeeded();
  await expect(bookmark).toHaveAttribute("aria-pressed", "true");
  const next = page.locator('.chapter-stream .hadith-record[id="2"]').getByRole("button", {name:"Bookmark this passage"});
  await next.scrollIntoViewIfNeeded();
  await expect(next).toHaveAttribute("aria-pressed", "false");
});

test("sparse numbered Hadith detail retains its bilingual columns and English action bar", async ({ page }) => {
  await page.goto("/ahmad:2331");
  const record = page.locator("#reading > .hadith-source-record");
  await expect(record.getByRole("link", { name: "ahmad:2331", exact: true })).toBeVisible();
  await expect(record.locator(".hadith-grade").first()).toContainText(/\S/);
  await expect(record.locator(".reminder-context a").first()).toBeVisible();
  await expect(record.getByRole("button", { name: "Bookmark this hadith" })).toBeVisible();
  const english = record.locator("section[lang=en]");
  const arabic = record.locator("section[lang=ar]");
  const languages = record.getByRole("group", { name: "Hadith text languages" });
  await expect(english).toBeVisible();
  await expect(arabic).toBeVisible();
  await expect(english.locator(".reading-action-bar")).toHaveCount(1);
  await languages.getByRole("button", {name:"Hide English"}).click();
  await expect(english).toHaveCount(0);
  await expect(arabic).toBeVisible();
  await expect(record.locator(".reading-action-bar")).toHaveCount(0);
  await languages.getByRole("button", {name:"Hide Arabic"}).click();
  await expect(arabic).toHaveCount(0);
  await expect(english.locator(".reading-action-bar")).toBeVisible();
  await languages.getByRole("button", {name:"Show Arabic"}).click();
  await expect(arabic).toBeVisible();
});
