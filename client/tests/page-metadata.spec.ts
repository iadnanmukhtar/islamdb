import { expect, test } from "@playwright/test";

test("crawler HTML identifies the selected Quran translation before hydration", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  await page.goto("/quran:2:255?utm_source=reader");
  await expect(page).toHaveTitle(/Surah al-Baqarah 2:255/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + "/quran/en-khattab/quran:2:255");
  const title = await page.title();
  const description = await page.locator('meta[name="description"]').getAttribute("content");
  expect(description).toMatch(/^al-Baqarah 2:255: Allah!/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title);
  await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute("content", description!);
  await page.close();
});

test("the tab title, canonical and sharing fields follow catalog navigation and Back", async ({ page, baseURL }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/books?tafsir");
  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveAttribute("href", baseURL + "/books?tafsir");
  await page.locator('a[href="/books?sharh"]:visible').first().click();
  await expect(canonical).toHaveAttribute("href", baseURL + "/books?sharh");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Hadith Unlocked | Hadith Explanations");
  await page.goBack();
  await expect(canonical).toHaveAttribute("href", baseURL + "/books?tafsir");
  await expect(page).toHaveTitle("Hadith Unlocked | Tafsir Books");
});

for (const path of ["/community/p/03b0f1a0-f5f1-454b-9f84-724997231639", "/blog/Iddah%20and%20Mourning"]) {
  test("anonymous link previews use the article's published cover on " + path, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, javaScriptEnabled: false, userAgent: "Twitterbot/1.0" });
    const shared = path.startsWith("/blog/") ? "/community/p/5c364feb-d06b-42d5-a0c2-02197dcd972f" : path;
    await page.goto(shared);
    await expect(page).toHaveURL(new URL(path, baseURL).href);
    const cover = await page.locator(".community-reading-cover > img").getAttribute("src");
    const image = new URL(cover!, baseURL).href;
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", image);
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", image);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
    const response = await page.request.get(image);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^image\//);
    expect((await response.body()).length).toBeGreaterThan(0);
    await page.close();
  });
}

test("robots and sitemap discovery reach public content and its covers", async ({ request, baseURL }) => {
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("Sitemap: " + baseURL + "/sitemap.xml");
  expect(await robots.text()).toContain("Allow: /api/v1/community/media/");
  const index = await request.get("/sitemap.xml");
  expect(index.headers()["content-type"]).toContain("application/xml");
  expect(await index.text()).toContain("<loc>" + baseURL + "/sitemap-articles.txt</loc>");
  const articles = await request.get("/sitemap-articles.txt");
  expect((await articles.text()).split("\n")).toContain(baseURL + "/blog/Iddah%20and%20Mourning");
  expect((await request.get("/sitemap-missing.txt")).status()).toBe(404);
  expect((await request.get("/sharh/nonexistent-unknown")).status()).toBe(404);
  const alias = await request.get("/books/?tafsir", { maxRedirects: 0 });
  expect(alias.status()).toBe(301);
  expect(new URL(alias.headers().location, baseURL).pathname).toBe("/books");
  expect(new URL(alias.headers().location, baseURL).search).toBe("?tafsir");
});
