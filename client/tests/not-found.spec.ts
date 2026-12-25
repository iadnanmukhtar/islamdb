import { expect, test } from "@playwright/test";

const examples = [
  ["/tirmidhi/missing-page", "Page not found", "/tirmidhi", "Tirmidhi"],
  ["/bukhari/999", "Chapter not found", "/bukhari", "chapter 999"],
  ["/ibnhisham:999999", "Item not found", "/ibnhisham", "item 999999"],
  ["/tirmidhi:999999", "Item not found", "/tirmidhi", "item 999999"],
  ["/tirmidhi/2/999", "Section not found", "/tirmidhi/2", "chapter 2"],
  ["/quran/en-saheeh-intl/999", "Chapter not found", "/quran/en-saheeh-intl", "chapter 999"],
];

test("missing references keep the reader in the known book", async ({ page, request }) => {
  for (const [path, title, href, detail] of examples) {
    await test.step(path, async () => {
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
      const recovery = page.locator(".reader-not-found");
      await expect(recovery.locator("p")).toContainText(detail);
      await expect(recovery.locator(".missing-primary")).toHaveAttribute("href", href);
      expect((await request.get(href)).status()).toBe(200);
    });
  }
});

test("unmatched URLs use the catch-all without loading a reader page", async ({page}) => {
  const direct = await page.goto("/t", {waitUntil: "domcontentloaded"});
  expect(direct?.status()).toBe(404);
  await expect(page.getByRole("heading", {name: "Page not found"})).toBeVisible();
  await expect(page.locator(".missing-primary")).toHaveAttribute("href", "/books");

  await page.goto("/about", {waitUntil: "domcontentloaded"});
  await page.waitForFunction(() => !document.documentElement.hasAttribute("data-reader-starting"));
  const unexpected: string[] = [];
  await page.route("**/api/v1/pages/t", route => {
    unexpected.push(route.request().url());
    return route.abort("failed");
  });
  // Exercise Solid's link navigation separately from document rendering.
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/t";
    a.textContent = "Open missing test page";
    document.querySelector(".page-body")!.prepend(a);
    Object.assign(window, { catchAllTestDocument: true });
  });
  await page.getByRole("link", {name: "Open missing test page"}).dispatchEvent("click", { button: 0 });
  await expect(page).toHaveURL(/\/t$/);
  await expect(page.getByRole("heading", {name: "Page not found"})).toBeVisible();
  expect(await page.evaluate(() => "catchAllTestDocument" in window)).toBe(true);
  expect(unexpected).toEqual([]);
});

test("recovery links preserve the intended reader, collection or site area", async ({page, request}) => {
  test.setTimeout(120_000);
  const cases = [
    ["/ibnhishm:1", "/ibnhisham:1", 404],
    ["/quran/en-saheeh-int/2/17", "/quran/en-saheeh-intl/2/17", 404],
    ["/quran/tafsir/mokhtasr/2/255", "/quran/tafsir/mokhtasar/2/255", 410],
    ["/sharh/bukhari-ibnhajr/bukhari:1", "/sharh/bukhari-ibnhajar/bukhari:1", 404],
    ["/mushaf-wars", "/quran/page?script=warsh", 404],
    ["/epub/ibnhishm", "/epub/ibnhisham", 404],
    ["/quran/tafsr/mokhtasar/2/255", "/quran/tafsir/mokhtasar/2/255", 404],
    ["/quran/2/255", "/quran:2:255", 416],
    ["/quran/2:255", "/quran:2:255", 404],
    ["/quran/juz/99", "/quran", 404],
    ["/quran/manzil/99", "/quran", 404],
    ["/qurn/2/17", "/quran/2/17", 404],
    ["/books/tafsir", "/books?tafsir", 404],
    ["/help/qurn", "/help/quran", 404],
    ["/notebok", "/notebook", 404],
    ["/bookmaks", "/bookmarks", 404],
    ["/settngs", "/settings", 404],
    ["/community/follwing", "/community/following", 404],
    ["/blog/unknown-post-for-route-test", "/blog", 404],
  ] as const;
  for (const [path, href, status] of cases) await test.step(path, async () => {
    const response = await page.goto(path, {waitUntil:"domcontentloaded"});
    expect(response?.status()).toBe(status);
    await expect(page.locator(".missing-primary")).toHaveAttribute("href", href);
    expect((await request.get(href)).status()).toBe(200);
  });
});
