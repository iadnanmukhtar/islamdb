import { expect, test } from "@playwright/test";
import { recentSearches, type ReaderHistory } from "../../shared/reader-history";

test("two devices share member searches and resume position independently of guest storage", async ({ browser }) => {
  const history: ReaderHistory = { searches: [] };
  async function device() {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      localStorage.setItem("islamdb-session", JSON.stringify({uid:"reader", token:"fixture"}));
      localStorage.setItem("hadithdb.recentSearches.v1", JSON.stringify(["/?q=guest"]));
      document.cookie = "quranMushafPage=99; Path=/";
    });
    await page.route("**/api/v1/login/session", route => route.fulfill({json:{user:{uid:"reader"}}}));
    await page.route("**/api/v1/user-settings/history", route => {
      expect(route.request().headers().authorization).toBe("Bearer fixture");
      const entry = route.request().postDataJSON();
      if (entry?.page) history.page = entry.page;
      if (entry?.search) history.searches = recentSearches([entry.search, ...history.searches]);
      return route.fulfill({json:history});
    });
    return page;
  }
  const first = await device();
  await first.goto("/quran?q=mercy");
  await expect.poll(() => history.searches.length, {timeout:15000}).toBe(1);
  await first.goto("/quran/page/17");
  await expect.poll(() => history.page, {timeout:15000}).toBe(17);
  const second = await device();
  await second.goto("/quran/page?memorize#test");
  await expect(second).toHaveURL(/\/quran\/page\/17\?memorize#test/);
  await second.goto("/quran?q=faith");
  await expect(second.locator(".recent-searches a")).toHaveText(["mercy"]);
  await expect(second.locator(".recent-searches a")).toHaveAttribute("href", /q=mercy/);
  await first.close();
  await second.close();
});

test("guest resume uses the device cookie without account requests", async ({page}) => {
  const calls: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/user-settings/history")) calls.push(request.url());
  });
  await page.goto("/quran/page/12");
  await expect.poll(() => page.evaluate(() => document.cookie)).toContain("quranMushafPage=12");
  await page.goto("/quran/page");
  await expect(page).toHaveURL(/\/quran\/page\/12$/);
  expect(calls).toEqual([]);
});
