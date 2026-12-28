import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    localStorage.setItem("islamdb-reader-preferences", JSON.stringify({
      translations: { preferredAlias: "en-khattab" },
    }));
  });
});

test("guest library and full directory omit Khattab, including shelf search", async ({page}) => {
  for (const path of ["/quran", "/books?translation"]) {
    const response = await page.goto(path);
    expect(await response!.text()).not.toMatch(/en-khattab|Mustafa Khattab|The Clear Quran/i);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await expect(page.locator(".library-shelf")).toContainText("Saheeh International");
    await expect(page.locator('a[href*="en-khattab"]')).toHaveCount(0);
    if (path.startsWith("/books")) await page.getByRole("button", { name: "Search books in this collection" }).click();
    await page.getByRole("searchbox", {name: /^Search books/}).fill("Khattab");
    await expect(page.locator(".library-volume:visible")).toHaveCount(0);
    await expect(page.locator('a[href*="en-khattab"]')).toHaveCount(0);
  }
});

test("old member filters disappear from guest results, history and Edit search", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hadithdb.recentSearches.v1",
    JSON.stringify(["/quran?q=mercy&tafsir=en-khattab&b=quran"])));
  await page.goto("/quran?q=faith&book=en-khattab");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await expect(page.getByRole("link", { name: "mercy", exact: true })).toHaveAttribute("href", "/quran?q=mercy&b=quran");
  await expect(page.locator('a[href*="en-khattab"]')).toHaveCount(0);
  await expect(page.locator(".search-results-heading")).toContainText("faith");
  await expect(page.locator(".search-results-layout")).not.toContainText("en-khattab");
  await page.getByRole("button", {name:"Edit search"}).click();
  await expect(page.locator(".command-search-dialog")).toBeVisible();
  await expect(page.locator(".command-search-dialog")).not.toContainText("en-khattab");
});

test("a member shelf cannot reappear after sign-out on the same device", async ({page}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("islamdb-session") === null)
      localStorage.setItem("islamdb-session", JSON.stringify({uid:"library-test", token:"fixture"}));
  });
  await page.route("**/api/v1/login/session", route => route.fulfill({json:{user:{uid:"library-test"}}}));
  await page.route("**/api/v1/login/logout", route => route.fulfill({json:{ok:true}}));
  // Simulate a stale response even after the session ends.
  await page.route("**/api/v1/library/quran", async route => {
    const data = await (await route.fetch()).json();
    data.shelves[0].books.push({alias:"en-khattab", type:"trans", name_en:"The Clear Quran", author:"Khattab"});
    await route.fulfill({json:data});
  });
  await page.goto("/quran");
  const memberBook = page.locator('.library-volume[href*="en-khattab"]');
  await expect(memberBook).toHaveCount(1);
  await page.getByRole("button", {name:"Profile menu"}).click();
  await page.getByRole("button", {name:"Sign out"}).click();
  await page.waitForURL("/");
  await expect(page.getByRole("button", {name:"Sign in with Google"})).toBeVisible();
  await page.locator('header a[href="/quran"]').first().click();
  await expect(page.locator(".library-shelf")).toContainText("Saheeh International");
  await expect(memberBook).toHaveCount(0);
});
