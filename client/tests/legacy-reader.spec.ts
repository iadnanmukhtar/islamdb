import { expect, test } from "@playwright/test";

test("old reader addresses redirect to verified reports and preserve options", async ({ request }) => {
  for (const [path, target] of [
    ["/misc:adhkar-241", "/adhkar:241"],
    ["/misc:mishkat-167", "/mishkat:167"],
    ["/sharh/mishkat-qari/misc:mishkat-167", "/sharh/mishkat-qari/mishkat:167"],
    ["/misc:adhkar-281", "/adhkar:281"],
    ["/misc:blg-106", "/bulugh:106"],
    ["/misc:sat-6210", "/ahmad-topical:6210"],
    ["/misc:sat-4650?lang=ar", "/ahmad-topical:4650?lang=ar"],
    ["/sharh/sharh-100432/misc:adhkar-307", "/sharh/sharh-100432/darimi:3515"],
    ["/reader/hadith/bukhari/similar/1?lang=en", "/bukhari:1?lang=en#similar"],
    ["/reader/hadith/bukhari/outline/19?lang=ar", "/bukhari/19/1?lang=ar"],
    ["/reader/hadith/matalib/outline", "/matalib"],
    ["/11:2", "/quran:11:2"],
    ["/quran/2:255", "/quran:2:255"],
  ]) {
    const response = await request.get(path, {maxRedirects: 0});
    expect(response.status(), path).toBe(301);
    expect(response.headers().location).toBe(new URL(target, response.url()).href);
    expect((await request.get(target)).status(), target).toBe(200);
  }
  for (const path of ["/misc:sat-999999", "/misc:unknown-00001", "/reader/hadith/ahmad-zuhd/similar/167",
    "/reader/hadith/ahmad-zuhd/outline", "/reader/hadith/bukhari/outline/99999"]) {
    expect((await request.get(path, {maxRedirects: 0})).status(), path).toBe(404);
  }
});

test("legacy assets resolve only for publicly readable content", async ({request}) => {
  const cover = await request.get("/api/v1/books/riyad-tatriz/cover.png");
  expect(cover.status()).toBe(200);
  expect(cover.headers()["content-type"]).toBe("image/png");
  for (const alias of ["ahmad-zuhd", "misc", "en-khattab"])
    expect((await request.get("/api/v1/books/" + alias + "/cover.png")).status()).toBe(404);
  const image = await request.get("/blog/Attachments/the-four-mawaqit.jpg", {headers: {"Sec-Fetch-Dest": "image"}});
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toMatch(/^image\//);
  const epub = await request.head("/sharh/jami-al-ulum.epub", {maxRedirects: 0});
  expect(epub.status()).toBe(301);
  expect(new URL(epub.headers().location).pathname).toBe("/api/v1/books/jami-al-ulum/download.epub");
});

test("slash links resolve the section before offering an ayah", async ({page}) => {
  for (const path of ["/11/2", "/tafseer/11/2", "/quran/error?status=404&ref=%2Fquran%2F11%2F2"]) {
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page).toHaveURL("/quran/11/2");
    await expect(page.locator('[data-study-ayah="11:15"]').first()).toBeVisible();
  }
  expect((await page.goto("/3/116"))?.status()).toBe(416);
  await expect(page.locator(".missing-primary")).toHaveAttribute("href", "/quran:3:116");
});

test("guests choose whether to open the default translation from the 404", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  for (const suffix of ["/quran:73:15", "/quran:73:15-16", "/23/7", ""]) {
    const path = "/quran/en-khattab" + suffix;
    const target = "/quran/en-saheeh-intl" + suffix;
    expect((await page.goto(path, {waitUntil: "domcontentloaded"}))?.status()).toBe(404);
    await expect(page).toHaveURL(path);
    await expect(page.locator(".missing-copy p")).toContainText("Sahih International, the default translation");
    await expect(page.locator(".missing-primary")).toHaveAttribute("href", target);
    await expect(page.locator("[data-reader-quran-book]")).toHaveCount(0);
    await page.locator(".missing-primary").click();
    await expect(page).toHaveURL(target);
    await expect(page.locator('[data-reader-quran-book="en-saheeh-intl"]').first()).toBeVisible();
  }
});

test("verifying the session restores the requested member edition on the same URL", async ({page}) => {
  await page.addInitScript(() => localStorage.setItem("islamdb-session", JSON.stringify({uid:"study-test", token:"fixture"})));
  await page.route("**/api/v1/login/session", route => route.fulfill({json:{user:{uid:"study-test"}}}));
  // Substitute a public payload for the edition here. API authorization is
  // exercised separately in translation-access.test.ts.
  await page.route("**/api/v1/pages/quran/en-khattab/**", async route => {
    const url = route.request().url().replace("/en-khattab/", "/en-saheeh-intl/");
    const data = await (await route.fetch({url})).json();
    data.book.alias = "en-khattab";
    await route.fulfill({json:data});
  });
  const path = "/quran/en-khattab/quran:73:15";
  await page.goto(path);
  await expect(page.locator("[data-reader-quran-book]").first()).toHaveAttribute("data-reader-quran-book", "en-khattab");
  await expect(page).toHaveURL(path);
});

test("missing subsections offer the verified parent and invalid guest links avoid another error", async ({page, request}) => {
  for (const [path, target] of [
    ["/quran/en-ahmedraza/17/1/2", "/quran/en-ahmedraza/17/1"],
    ["/quran/error/410/quran/49/2/4", "/quran/49/2"],
    ["/quran/en-khattab/17/1/2", "/quran/en-saheeh-intl/17/1"],
    ["/quran/en-khattab/10/1/4", "/quran/en-saheeh-intl/10/1/4"],
    ["/quran/en-khattab/quran:1:5-9", "/quran/en-saheeh-intl"],
    ["/quran/en-khattab/999", "/quran/en-saheeh-intl"],
  ]) {
    expect((await page.goto(path, {waitUntil:"domcontentloaded"}))?.status(), path).toBe(404);
    await expect(page.locator(".missing-primary")).toHaveAttribute("href", target);
    expect((await request.get(target)).status(), target).toBe(200);
  }
});
