import { expect, test } from "@playwright/test";

function structuredPage(html: string) {
  const scripts = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)];
  expect(scripts).toHaveLength(1);
  const graph = JSON.parse(scripts[0][1])["@graph"];
  return graph.find((node: { mainEntity?: unknown }) => node.mainEntity);
}

test("reading breadcrumbs use absolute links on the owning host and end at the canonical page", async ({request}) => {
  for (const [path, expected] of [
    ["/bukhari:7174", ["/", "/bukhari", "/bukhari:7174"]],
    ["/bukhari/10/29", ["/", "/bukhari", "/bukhari/10/29"]],
    ["/history:466", ["/", "/history", "/history:466"]],
    ["/quran/tafsir/shanqiti", ["/quran", "/quran/tafsir/shanqiti"]],
    ["/quran/tafsir/iji/quran:73:1-19", ["/quran", "/quran/tafsir/iji", "/quran/tafsir/iji/quran:73:1-19"]],
    ["/quran:15:43", ["/quran", "/quran/en-saheeh-intl", "/quran/en-saheeh-intl/quran:15:43"]],
  ] as const) {
    const host = path.startsWith("/quran") ? "quran.islamunlocked.com" : "hadithunlocked.com";
    const response = await request.get(path, { headers: { Host: host, "X-Forwarded-Proto": "https" }, maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    const page = structuredPage(await response.text());
    expect(page.breadcrumb["@type"]).toBe("BreadcrumbList");
    expect(page.breadcrumb.itemListElement).toEqual(expected.map((part, index) => ({
      "@type": "ListItem", name: expect.stringMatching(/\S/), position: index + 1, item: "https://" + host + part,
    })));
    expect(page.breadcrumb.itemListElement.at(-1).item).toBe(page.url);
  }
});

test("a numbered History citation identifies one passage before and after navigation", async ({page, baseURL}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  const ref = "/history:2174";
  const response = await page.goto(ref + "?utm_source=reader&limit=10");
  expect(response!.status()).toBe(200);
  const html = await response!.text();
  const entity = structuredPage(html);
  expect(entity.url).toBe(baseURL + ref);
  expect(entity.mainEntity.identifier).toBe("history:2174");
  expect(entity.name).toContain("Arqam");
  expect(html.match(/<article\b[^>]*\bid="\d+"/g)).toHaveLength(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + ref);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", baseURL + ref);
  await expect(page.locator('article.hadith-record')).toHaveCount(1);
  await expect(page.locator('[data-section-url="/history:2174"] article[id="2174"]')).toBeVisible();
  await expect(page.getByRole("heading", {level: 1})).toHaveText("History 2174");
  await expect(page.locator('[data-paging="next"]')).toHaveAttribute("href", "/history:2175");
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(baseURL + "/history:2175");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + "/history:2175");
  await expect(page.locator('article.hadith-record')).toHaveAttribute("id", "2175");
  await expect(page.locator('[data-paging="prev"]')).toHaveAttribute("href", ref);
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(baseURL + ref);
  await expect(page.locator('article.hadith-record')).toHaveAttribute("id", "2174");
  await page.locator('.chapter-breadcrumbs [lang="en"] a').first().click();
  await expect(page).toHaveURL(baseURL + "/history/4/1?o=50#2174");
  await expect(page.locator('article[id="2174"]')).toBeInViewport();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + "/history/4/1?o=50");
});

test("forum posts keep their author, publication date and body with only an authored headline", async ({request, baseURL}) => {
  for (const [id, titled] of [
    ["5c0ce533-31e1-4ece-89ca-e1c84e088528", true],
    ["4168f6f9-9657-4a3e-9618-0b34163e109a", false],
  ] as const) {
    const path = "/community/p/" + id;
    const page = structuredPage(await (await request.get(path)).text());
    const post = page.mainEntity;
    expect(post["@type"]).toBe("SocialMediaPosting");
    expect(post.url).toBe(baseURL + path);
    expect(post.author.name).toBeTruthy();
    expect(post.author.url).toContain(baseURL + "/community/@");
    expect(Date.parse(post.datePublished)).toBeGreaterThan(0);
    expect(post.text || post.image?.[0].url).toBeTruthy();
    expect(!!post.headline).toBe(titled);
    expect(page.breadcrumb).toBeUndefined();
  }
});

test("dictionary word titles include the headword, gloss and brand in HTML and after navigation", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  const title = "كَبَّرَ — to magnify | Quran Dictionary";
  const response = await page.goto("/quran/dictionary/كبّر");
  const html = await response!.text();
  expect(html.match(/<title\b[^>]*>(.*?)<\/title>/)?.[1]).toBe(title);
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await expect(page).toHaveTitle(title);
  await page.getByRole("searchbox", { name: "Search a word or root" }).fill("طغى");
  await expect(page).toHaveTitle(title);
  await page.locator('a.dictionary-result[href$="/' + encodeURIComponent("طغى") + '"]').filter({hasText: '(has) transgressed'}).click();
  await expect(page).toHaveTitle("طَغَى — (has) transgressed | Quran Dictionary");
  await page.goBack();
  await expect(page).toHaveTitle(title);
  await page.locator(".dictionary-page h1 a").click();
  await expect(page).toHaveTitle("Quran dictionary | Quran Unlocked");
});

test("tab titles identify the source in the initial HTML and in Chrome", async ({ page }) => {
  for (const [path, title] of [
    ["/", "Hadith Unlocked — Search the hadith collections"],
    ["/quran", "Quran Unlocked — Quranic studies library"],
    ["/bukhari", "Sahih al-Bukhari — Contents | Hadith Unlocked"],
    ["/quran/en-pickthall/quran:2:255", "2:255 — Pickthall — al-Baqarah | Quran Unlocked"],
    ["/quran/translations/quran:2:255", "2:255 — Translations — al-Baqarah | Quran Unlocked"],
    ["/quran/tafsir/ibn-kathir/quran:2:255", "2:255 — Ibn Kathir — al-Baqarah | Quran Unlocked"],
    ["/hisn/introduction/1", "Hisn al-Muslim — Introduction 1 | Hadith Unlocked"],
    ["/community/moderation", "Community moderation | Hadith Unlocked"],
    ["/notebook", "My notebook | Hadith Unlocked"],
    ["/notebook/app", "Notebook"],
  ]) {
    const response = await page.goto(path);
    expect((await response!.text()).match(/<title\b[^>]*>(.*?)<\/title>/)?.[1], path).toBe(title);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await expect(page).toHaveTitle(title);
  }
});

test("shared note titles stay out of browser history", async ({page}) => {
  await page.route("https://**", route => route.abort());
  await page.route("**/api/v1/notebook/shared/test-title", route =>
    route.fulfill({ json: { title: "Sample heading", html: "<p>Sample text</p>" } }));
  await page.goto("/help");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  // Open through the router so the mocked note never needs a real share token.
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "/notebook/shared/test-title";
    document.body.append(link);
    link.click();
  });
  await expect(page.getByRole("heading", { name: "Sample heading" })).toBeVisible();
  await expect(page).toHaveTitle("Shared note | Hadith Unlocked");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex,nofollow");
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
});

test("crawler HTML identifies the selected Quran translation before hydration", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  await page.goto("/quran:2:255?utm_source=reader");
  await expect(page).toHaveTitle("2:255 — Sahih International — al-Baqarah | Quran Unlocked");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + "/quran/en-saheeh-intl/quran:2:255");
  const description = await page.locator('meta[name="description"]').getAttribute("content");
  expect(description).toMatch(/^al-Baqarah 2:255: Allāh - there is no deity except Him/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /^Surah al-Baqarah 2:255 \| /);
  await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute("content", description!);
  await page.close();
});

test("the tab title, canonical and sharing fields follow catalog navigation and Back", async ({ page, baseURL }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/books?tafsir");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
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
  await expect(page).toHaveTitle("Tafsir books | Hadith Unlocked");
});

for (const path of ["/community/p/03b0f1a0-f5f1-454b-9f84-724997231639", "/blog/Iddah%20and%20Mourning"]) {
  test("anonymous link previews use the article's published cover on " + path, async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, javaScriptEnabled: false, userAgent: "Twitterbot/1.0" });
    const shared = path.startsWith("/blog/") ? "/community/p/5c364feb-d06b-42d5-a0c2-02197dcd972f" : path;
    await page.goto(shared);
    await expect(page).toHaveURL(new URL(path, baseURL).href);
    const cover = await page.locator(".community-reading-cover > img").getAttribute("src");
    const image = new URL(cover!, baseURL).href;
    const article = structuredPage(await page.content()).mainEntity;
    expect(article["@type"]).toBe(path.startsWith("/blog/") ? "BlogPosting" : "Article");
    expect(article.url).toBe(new URL(path, baseURL).href);
    expect(article.image).toEqual([{ "@type": "ImageObject", url: image }]);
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
    const preview = path.includes("/tafsir/") ? "/api/v1/books/mokhtasar/cover.png" : "/pwa/quran-512.png";
    expect(doc).toMatchObject({
      logo: "/static/img/quran-logo2.svg", footer: "/static/img/quran-logo2.svg", icon: "/static/img/quran-logo2.svg",
      touch: "/static/img/quran-apple-touch-icon.png", manifest: "/quran.webmanifest", site: "Quran Unlocked",
      social: expect.stringContaining(preview), twitter: expect.stringContaining(preview),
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
    expect(body.includes("/sitemap-history.txt")).toBe(host === hadith);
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

test("canonical outlines and public article images embed real API paths", async ({ request }) => {
  const outline = "/books/shuab/canonical-toc/reader-outline";
  const chapter = await request.get("/shuab/canonical/call");
  expect(chapter.status()).toBe(200);
  const markup = await chapter.text();
  expect(markup).toContain('"/api/v1' + outline + '"');
  expect(markup).not.toContain('"' + outline + '"');
  expect((await request.get("/api/v1" + outline)).status()).toBe(200);

  for (const path of ["/", "/community", "/blog/", "/blog/Iddah%20and%20Mourning"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    expect(html.match(/["']\/community\/(media|profile-photo)\//g), path).toBeNull();
    expect(html).not.toContain("/api/v1/api/v1/");
  }
});

test("search state does not expose an internal search URL", async ({ request }) => {
  for (const path of ["/", "/quran"]) {
    const response = await request.get(path + "?q=mercy&limit=invalid");
    const html = await response.text();
    expect(html).toContain("Search is temporarily unavailable");
    expect(html).not.toContain('"/search?q=');
  }
});

test("book links expose shelf covers before hydration", async ({ request, baseURL }) => {
  const covers = new Map<string, string>();
  for (const [path, alias] of [["/quran/tafsir/makki", "makki"], ["/quran/tafsir/makki/quran:2:143", "makki"],
    ["/bukhari", "bukhari"], ["/bukhari:7174", "bukhari"],
    ["/bukhari/10/29", "bukhari"], ["/quran/tafsir/mokhtasar/quran:2:143", "mokhtasar"]]) {
    const html = await (await request.get(path)).text();
    const image = html.match(/<meta[^>]+property="og:image"[^>]*content="([^"]+)"/)?.[1] || "";
    expect(image.split("?")[0]).toBe(baseURL + "/api/v1/books/" + alias + "/cover.png");
    expect(new URL(image).searchParams.get("v")).toMatch(/^[a-z0-9]+$/);
    expect(image).toBe(covers.get(alias) ?? image);
    covers.set(alias, image);
    for (const tag of ["og:image", "twitter:image"]) {
      const meta = html.match(new RegExp('<meta[^>]+(?:property|name)="' + tag + '"[^>]*>'))?.[0];
      expect(meta, path).toContain('content="' + image + '"');
    }
    const response = await request.get(image);
    expect(response.headers()["content-type"]).toContain("image/png");
    expect(response.headers()["cache-control"]).toContain("no-cache");
    const png = await response.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 512]);
  }
  expect((await request.get("/api/v1/books/no-such-book/cover.png")).status()).toBe(404);
});
