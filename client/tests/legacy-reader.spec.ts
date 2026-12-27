import { expect, test } from "@playwright/test";

test("old reader addresses redirect to verified reports and preserve options", async ({ request }) => {
  for (const [path, target] of [
    ["/misc:adhkar-241", "/adhkar:241"],
    ["/misc:sat-4650?lang=ar", "/ahmad-topical:4650?lang=ar"],
    ["/sharh/sharh-100432/misc:adhkar-307", "/sharh/sharh-100432/darimi:3515"],
    ["/reader/hadith/bukhari/similar/1?lang=en", "/bukhari:1?lang=en#similar"],
    ["/tafseer/11/2", "/quran:11:2"],
    ["/3/116", "/quran:3:116"],
  ]) {
    const response = await request.get(path, {maxRedirects: 0});
    expect(response.status(), path).toBe(301);
    expect(response.headers().location).toBe(new URL(target, response.url()).href);
    expect((await request.get(target)).status(), target).toBe(200);
  }
  for (const path of ["/misc:sat-999999", "/misc:unknown-00001", "/reader/hadith/ahmad-zuhd/similar/167"]) {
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

test("guest links to a member edition retain the passage and use the public edition", async ({page}) => {
  const restricted: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/v1/pages/quran/en-khattab")) restricted.push(request.url());
  });
  for (const address of ["quran:73:15", "23/7"]) {
    const response = await page.goto("/quran/en-khattab/" + address);
    expect(response?.status()).toBe(200);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await expect(page.locator("[data-reader-quran-book]").first()).toHaveAttribute("data-reader-quran-book", "en-saheeh-intl");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp("/quran/en-saheeh-intl/" + address + "$"));
    await expect(page.locator('a[href*="en-khattab"]')).toHaveCount(0);
  }
  expect(restricted).toEqual([]);
});
