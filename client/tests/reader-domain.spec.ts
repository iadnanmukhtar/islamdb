import { expect, test } from "@playwright/test";

test("Quran to Riyad navigation switches documents and page failures identify the endpoint", async ({page, baseURL}) => {
  const quran = "https://quran.islamunlocked.com";
  const hadith = "https://hadithunlocked.com";
  const wrongApi: string[] = [];
  let blockPage = false;
  await page.context().route("**/*", async route => {
    const url = new URL(route.request().url());
    if (![quran, hadith].includes(url.origin)) return route.abort();
    if (url.origin === quran && url.pathname.startsWith("/quran/api/v1/")) wrongApi.push(url.pathname);
    if (blockPage && url.pathname === "/api/v1/pages/bukhari") return route.abort("failed");
    const response = await route.fetch({
      url: new URL(url.pathname + url.search, baseURL).href,
      headers: { Host: url.host, "X-Forwarded-Proto": "https" }, maxRedirects: 0,
    });
    await route.fulfill({response});
  });
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  const clickLocalLink = (href: string) => page.evaluate(href => {
    const a = document.createElement("a");
    a.href = href;
    document.body.append(a);
    a.click();
  }, href);

  await page.goto(quran + "/quran");
  await page.waitForFunction(() => Boolean((window as any)._$HY?.completed));
  await expect(page.locator(".site-primary-nav").getByText("Hadith")).toHaveAttribute("href", hadith + "/");
  await clickLocalLink("/riyad?book=1#contents");
  await expect(page).toHaveURL(hadith + "/riyad?book=1#contents");
  await expect(page.locator("h1").first()).toContainText(/Riy[aā]/i);
  await expect(page.locator(".site-primary-nav").getByText("Quran")).toHaveAttribute("href", quran + "/quran");
  expect(wrongApi).toEqual([]);

  await expect(page.locator("#toc-details-toggle")).toHaveAttribute("aria-expanded", "false");
  blockPage = true;
  const failure = page.waitForEvent("console", msg => msg.type() === "error" && msg.text().includes("Reader page request failed"));
  await clickLocalLink("/bukhari");
  const message = await failure;
  expect(await message.args()[1].jsonValue()).toMatchObject({method:"GET", endpoint:hadith + "/api/v1/pages/bukhari", online:true});
  const alert = page.getByRole("alert").filter({hasText:"The reader couldn’t load this page."});
  await expect(alert.getByRole("link", {name:"Try again"})).toBeVisible();
  blockPage = false;
  await alert.getByRole("link", {name:"Try again"}).click();
  await expect(alert).toHaveCount(0);
  await expect(page.getByRole("button", {name:"Show sections for chapter 1", exact:true})).toBeVisible();
  await page.context().unrouteAll({ behavior: "wait" });
});

test("the reader redirects pages between production hosts and serves shared resources on both", async ({ request }) => {
  const shell = await request.get("/offline");
  test.skip(!(await shell.text()).includes("/_build/assets/"), "Production host headers require a built reader");
  const quran = "quran.islamunlocked.com";
  const hadith = "hadithunlocked.com";
  for (const [host, path, target] of [
    [hadith, "/quran/en-saheeh-intl?toc=surahs", "https://" + quran + "/quran/en-saheeh-intl?toc=surahs"],
    ["www." + hadith, "/quran:2:255", "https://" + quran + "/quran:2:255"],
    [hadith, "/passage:2:255", "https://" + quran + "/passage:2:255"],
    [quran, "/muslim?book=1", "https://" + hadith + "/muslim?book=1"],
    [quran, "/", "https://" + quran + "/quran"],
    [quran, "/quran/translations?lang=en", "https://" + hadith + "/books?translation&lang=en"],
    [quran, "/quran/tafsir?lang=ar", "https://" + hadith + "/books?tafsir&lang=ar"],
    [quran, "/quran/review?help", "https://" + hadith + "/help/mudhakkir"],
    [hadith, "/mudhakkir?ref=2:255", "https://" + quran + "/quran/review?ref=2:255"],
  ]) {
    for (const method of ["GET", "HEAD"]) {
      const response = await request.fetch(path, { method, headers: { Host: host }, maxRedirects: 0 });
      expect(response.status(), host + path).toBe(302);
      expect(response.headers().location).toBe(target);
    }
  }
  const short = await request.get("/en-saheeh-intl?toc=surahs", { headers: { Host: quran }, maxRedirects: 0 });
  expect(short.status()).toBe(301);
  expect(new URL(short.headers().location).hostname).toBe(quran);
  expect(new URL(short.headers().location).pathname).toBe("/quran/en-saheeh-intl");
  for (const host of [quran, hadith]) {
    for (const path of ["/api/v1/health", "/quran/api/v1/health", "/offline", "/robots.txt", "/quran.webmanifest"]) {
      const response = await request.get(path, { headers: { Host: host }, maxRedirects: 0 });
      expect(response.status(), host + path).toBe(200);
      expect(response.headers().location).toBeUndefined();
    }
    const rejected = await request.post("/api/v1/notebook/drive/connect", {
      headers: { Host: host, Origin: "https://unrelated.example" }, maxRedirects: 0,
    });
    expect(rejected.status()).toBe(403);
  }
});

test("Quran reader HTML links directly to the owning host for catalogs, EPUB, help and settings", async ({ request }) => {
  const hadith = "https://hadithunlocked.com";
  const headers = { Host: "quran.islamunlocked.com" };
  for (const [path, links] of [
    ["/quran", [hadith + "/books?tafsir"]],
    ["/quran/translations/quran:15:43", [hadith + "/books?translation", "/quran/settings"]],
    ["/quran/tafsir/nasafi", [hadith + "/epub/nasafi"]],
    ["/quran/en-saheeh-intl", [hadith + "/epub/en-saheeh-intl"]],
    ["/quran/review", [hadith + "/help/mudhakkir"]],
  ] as const) {
    const response = await request.get(path, { headers, maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    for (const link of links) expect(html, path).toContain('href="' + link + '"');
    expect(html, path).not.toMatch(/<a\b[^>]*href="\/(?:settings"|books\?translation"|quran\/tafsir"|epub\/|help\/mudhakkir")/);
  }
});

test("catalog aliases preserve a single-origin reader and query options", async ({ request, baseURL }) => {
  for (const [path, target, status] of [
    ["/quran/tafsir?lang=ar", "/books?tafsir&lang=ar", 301],
    ["/sharh?lang=en", "/books?sharh&lang=en", 302],
    ["/quran/translations?lang=en", "/books?translation&lang=en", 302],
    ["/quran/review?help", "/help/mudhakkir", 301],
    ["/mudhakkir?ref=2:255", "/quran/review?ref=2:255", 302],
  ] as const) {
    const response = await request.get(path, {maxRedirects: 0});
    expect(response.status(), path).toBe(status);
    expect(new URL(response.headers().location, baseURL).href).toBe(new URL(target, baseURL).href);
  }
});

test("the Hadith catalog links directly to Quran books in crawler HTML and JSON-LD", async ({ request }) => {
  const hadith = "hadithunlocked.com";
  const quran = "https://quran.islamunlocked.com";
  for (const collection of ["tafsir", "translation", "mushaf"]) {
    const response = await request.get("/books?" + collection, { headers: { Host: hadith }, maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('href="' + quran + '/quran"');
    expect(html).not.toMatch(/<a\b[^>]*href="(?:https?:\/\/hadithunlocked\.com)?\/quran(?:[:/?#"])/);
    const data = html.match(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/s);
    const page = JSON.parse(data![1])["@graph"][1];
    expect(new URL(page.url).hostname).toBe(hadith);
    const items = page.mainEntity.itemListElement;
    expect(items.length).toBeGreaterThan(0);
    for (const { item } of items) {
      expect(item.url).toMatch(/^https:\/\/quran\.islamunlocked\.com\/quran\//);
      expect(item["@id"]).toBe(item.url + "#book");
      expect(html).toContain('href="' + item.url + '"');
    }
  }
});
