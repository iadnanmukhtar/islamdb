import { expect, test } from "@playwright/test";

test("Quran to Riyad navigation switches documents and page failures identify the endpoint", async ({page, baseURL}) => {
  const quran = "https://quran.islamunlocked.com";
  const hadith = "https://hadithunlocked.com";
  const wrongApi: string[] = [];
  let blockPage = false;
  await page.context().route("**/*", async route => {
    const url = new URL(route.request().url());
    if (![quran, hadith].includes(url.origin)) return route.abort();
    if (url.origin === quran && url.pathname.startsWith("/api/v1/")) wrongApi.push(url.pathname);
    if (blockPage && url.pathname === "/api/v1/pages/bukhari") return route.abort("failed");
    const response = await route.fetch({url: new URL(url.pathname + url.search, baseURL).href, maxRedirects: 0});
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
  await clickLocalLink("/riyad?book=1#contents");
  await expect(page).toHaveURL(hadith + "/riyad?book=1#contents");
  await expect(page.locator("h1").first()).toContainText(/Riy[aā]/i);
  expect(wrongApi).toEqual([]);

  await page.waitForFunction(() => Boolean((window as any)._$HY?.completed));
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
});
