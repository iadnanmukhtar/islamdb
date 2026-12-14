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
  const catalogId = async () => {
    const json = await page.locator('head script[type="application/ld+json"]').textContent();
    return JSON.parse(json!)["@graph"][1].mainEntity["@id"];
  };
  await expect.poll(catalogId).toBe(baseURL + "/books?tafsir#catalog");
  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveAttribute("href", baseURL + "/books?tafsir");
  await page.locator('a[href="/books?sharh"]:visible').first().click();
  await expect(canonical).toHaveAttribute("href", baseURL + "/books?sharh");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Hadith Unlocked | Hadith explanations");
  await expect.poll(catalogId).toBe(baseURL + "/books?sharh#catalog");
  await page.goBack();
  await expect.poll(catalogId).toBe(baseURL + "/books?tafsir#catalog");
  await expect(canonical).toHaveAttribute("href", baseURL + "/books?tafsir");
  await expect(page).toHaveTitle("Hadith Unlocked | Tafsir books");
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

test("crawler HTML connects the catalog, hadith and section to one work", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  async function entity(path: string) {
    await page.goto(path);
    const graph = JSON.parse(await page.locator('head script[type="application/ld+json"]').innerText())["@graph"];
    return graph.find((node: { mainEntity?: unknown }) => node.mainEntity).mainEntity;
  }
  const catalog = await entity("/books?hadith");
  const listed = catalog.itemListElement.find((entry: { item: { url: string } }) => entry.item.url === baseURL + "/bukhari").item;
  const book = await entity("/bukhari");
  expect(listed["@id"]).toBe(book["@id"]);
  expect(book.sameAs).toBe("https://www.wikidata.org/entity/Q1023470");
  const hadith = await entity("/bukhari:100");
  const section = await entity("/bukhari/3/34");
  expect(hadith.isPartOf["@id"]).toBe(section["@id"]);
  expect(section.isPartOf["@type"]).toBe("Chapter");
  expect(section.isPartOf.isPartOf["@id"]).toBe(book["@id"]);
  expect(section.isPartOf.isPartOf.author["@id"]).toBe(book.author["@id"]);
  const translation = await entity("/quran:2:255");
  expect(translation.translationOfWork["@id"]).toBe((await entity("/quran/translations/quran:2:255"))["@id"]);
  expect(translation.translationOfWork.isPartOf.isPartOf.sameAs).toBe("https://www.wikidata.org/entity/Q428");
  const firstSection = await entity("/quran/2");
  await expect(page).toHaveURL(baseURL + "/quran/2/1");
  expect(firstSection.translationOfWork.isPartOf["@id"]).toBe(translation.translationOfWork.isPartOf["@id"]);
  await page.goto("/settings");
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(0);
  await page.close();
});

test("the Quran translation revision stays in the reading column at both rail layouts", async ({ page }) => {
  await page.goto("/quran/translations/quran:6:82");
  const caption = page.locator(".page-updated");
  const modified = await page.locator('meta[property="og:updated_time"]').getAttribute("content");
  expect(modified).toBeTruthy();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(caption).toHaveCount(1);
    await expect(caption).toBeVisible();
    await expect(page.locator("section.col-lg > .page-updated")).toHaveCount(1);
    await expect(caption).toHaveCSS("text-transform", "none");
    await expect(caption.locator("time")).toHaveAttribute("datetime", modified!);
  }
});

test("Quran branding follows direct requests, client navigation and Back", async ({page, request}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  for (const path of ["/quran", "/quran:2:255", "/quran/tafsir/mokhtasar/quran:2:143", "/quran/review", "/quran/page/2?memorize"]) {
    const response = await request.get(path);
    expect(response.ok()).toBeTruthy();
    const doc = await page.evaluate(markup => {
      const html = new DOMParser().parseFromString(markup, "text/html");
      const attr = (selector: string, key: string) => html.querySelector(selector)?.getAttribute(key);
      return {
        logo: attr(".unlocked-brand img", "src"), footer: attr(".ux-footer-brand img", "src"),
        icon: attr('link[rel="icon"]', "href"), touch: attr('link[rel="apple-touch-icon"]', "href"),
        manifest: attr('link[rel="manifest"]', "href"), site: attr('meta[property="og:site_name"]', "content"),
        social: attr('meta[property="og:image"]', "content"), twitter: attr('meta[name="twitter:image"]', "content"),
        website: JSON.parse(html.querySelector('script[type="application/ld+json"]')?.textContent || "{}")["@graph"]?.[0],
      };
    }, await response.text());
    expect(doc).toMatchObject({
      logo: "/static/img/quran-logo2.svg", footer: "/static/img/quran-logo2.svg", icon: "/static/img/quran-logo2.svg",
      touch: "/static/img/quran-apple-touch-icon.png", manifest: "/quran.webmanifest", site: "Quran Unlocked",
      social: expect.stringMatching(/\/pwa\/quran-512\.png$/), twitter: expect.stringMatching(/\/pwa\/quran-512\.png$/),
    });
    if (!path.includes("?memorize")) expect(doc.website).toMatchObject({name: "Quran Unlocked", url: expect.stringMatching(/\/quran$/)});
  }
  const manifest = await (await request.get("/quran.webmanifest")).json();
  expect(manifest).toMatchObject({name: "Quran Unlocked", start_url: "/quran"});
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBeTruthy();
  await page.goto("/");
  const icon = page.locator('head link[rel="icon"]');
  await expect(icon).toHaveAttribute("href", "/static/img/logo2.svg");
  await page.locator('.site-primary-nav a[href="/quran"]').click();
  await expect(icon).toHaveAttribute("href", "/static/img/quran-logo2.svg");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/quran.webmanifest");
  await page.goBack();
  await expect(icon).toHaveAttribute("href", "/static/img/logo2.svg");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
});

test("each reader domain advertises its own sitemap and accepts its old addresses", async ({ request }) => {
  const hadith = "hadithunlocked.com", quran = "quran.islamunlocked.com";
  const get = (host: string, path: string) => request.get(path, {headers: {Host: host}, maxRedirects: 0});
  for (const host of [hadith, quran]) {
    const index = await get(host, "/sitemap.xml");
    expect(index.status()).toBe(200);
    const body = await index.text();
    expect(body.includes("/sitemap-tafsir-nasafi.txt")).toBe(host === quran);
    expect(body.includes("/sitemap-2.txt")).toBe(host === quran);
    expect(body.includes("/sitemap-1.txt")).toBe(host === hadith);
    expect(body.includes("/sitemap-articles.txt")).toBe(host === hadith);
    expect(body).toContain("/sitemap-updates.xml");
    const updates = await get(host, "/sitemap-updates.xml");
    expect(updates.status()).toBe(200);
    const urls = Array.from((await updates.text()).matchAll(/<loc>(.*?)<\/loc>/g), m => new URL(m[1]));
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url.hostname).toBe(host);
      expect(url.pathname.startsWith("/quran/")).toBe(host === quran);
    }
  }
  for (const page of [1, 3, 4]) {
    const old = await get(quran, "/sitemap-" + page + ".txt");
    expect(old.status()).toBe(301);
    expect(new URL(old.headers().location).pathname).toBe("/sitemap.xml");
    expect(new URL(old.headers().location).hostname).toBe(quran);
  }
  const tafsir = await get(hadith, "/sitemap-tafsir-nasafi.txt");
  expect(tafsir.status()).toBe(301);
  expect(tafsir.headers().location).toBe("https://" + quran + "/sitemap-tafsir-nasafi.txt");
});

test("embedded reader lookups use API URLs rather than nonexistent document routes", async ({ request, page }) => {
  const report = await request.get("/ahmad:25959");
  expect(report.status()).toBe(200);
  const html = await report.text();
  expect(html).toContain('"/api/v1/reader/hadith/ahmad/similar/25959"');
  expect(html).not.toContain('"/reader/hadith/ahmad/similar/25959"');

  const path = "/shuab?view=canonical&topic=call";
  const lookup = "/api/v1/pages" + path;
  const warmed = page.waitForResponse(response => response.url().endsWith(lookup));
  await page.goto(path);
  const manifest: string[] = JSON.parse(await page.locator("#reader-static-paths").textContent() || "[]");
  expect(manifest).toContain(lookup);
  expect(manifest.every(url => url.startsWith("/api/v1/"))).toBe(true);
  expect((await warmed).status()).toBe(200);
});
