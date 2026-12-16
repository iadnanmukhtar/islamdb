import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1366]) {
  test(`Introduction language and size changes keep the active article in place at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    const base = "/sharh/sharh-hisn/introduction";
    await page.goto(base);
    const article = page.locator("#article-6");
    await article.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await article.evaluate(el => el.scrollIntoView({ behavior: "instant" }));
    await expect(page).toHaveURL(base + "/6");
    const position = () => article.evaluate(el => el.getBoundingClientRect().top);
    const top = await position();
    await article.getByRole("button", { name: "Hide English" }).click();
    await expect(article.getByRole("button", { name: "Arabic must remain visible" })).toBeDisabled();
    await expect(page.locator("#article-3 .passage-columns > [lang=en]")).toBeHidden();
    await expect.poll(async () => Math.abs(await position() - top)).toBeLessThan(1);
    await expect(page).toHaveURL(base + "/6");
    await article.getByRole("button", { name: "Show English" }).click();
    await expect(page.locator("#article-3 .passage-columns > [lang=en]")).toBeVisible();
    await expect.poll(async () => Math.abs(await position() - top)).toBeLessThan(1);
    const size = page.getByRole("button", { name: "Passage text size" });
    await size.click();
    await page.getByRole("slider", { name: "Passage text size" }).press("End");
    await expect(size).toContainText("125%");
    await expect.poll(async () => Math.abs(await position() - top)).toBeLessThan(1);
    await expect(page).toHaveURL(base + "/6");
  });
}

test("Chapters and introductions share language preferences without hiding monolingual text", async ({ page }) => {
  await page.goto("/hisn/1/1");
  const controls = page.getByRole("group", { name: "Section text languages" }).first();
  await expect(page.getByRole("button", { name: "Passage text size" })).toBeVisible();
  await controls.getByRole("button", { name: "Hide English" }).click();
  await expect(controls.getByRole("button", { name: "Show English" })).toBeVisible();
  await page.goto("/hisn/introduction");
  await expect(controls.getByRole("button", { name: "Show English" })).toBeVisible();
  await expect(page.locator("#article-2 .passage-columns > [lang=en]")).toBeHidden();
  await expect(page.locator("#article-2 .passage-columns > [lang=ar]")).toBeVisible();
  await page.goto("/quran/tafsir/easy-tajwid/introduction");
  await expect(page.locator("article .passage-columns")).toContainText("All praise is due to Allah");
  await expect(page.locator("article .passage-columns")).toBeVisible();
  await expect(controls).toHaveCount(0);
  await page.goto("/sharh/sharh-hisn/introduction/3");
  await controls.getByRole("button", { name: "Show English" }).click();
  await controls.getByRole("button", { name: "Hide Arabic" }).click();
  await page.goto("/hisn/1/1");
  await expect(controls.getByRole("button", { name: "Show Arabic" })).toBeVisible();
});

test("Passage size scales introduction titles, both languages and notes independently of the dock", async ({ page }) => {
  await page.goto("/hisn/introduction");
  const size = page.getByRole("button", { name: "Passage text size" });
  await size.click();
  const fonts = () => page.locator("#article-1").evaluate(article =>
    [".passage-heading h2", ".passage-heading h2[lang=ar]", "[lang=en] p", "[lang=ar] p", ".footnotes p"]
      .map(selector => parseFloat(getComputedStyle(article.querySelector(selector)!).fontSize)));
  const original = await fonts();
  const dock = await size.evaluate(el => getComputedStyle(el).fontSize);
  await page.getByRole("slider", { name: "Passage text size" }).press("End");
  await expect(size).toContainText("125%");
  await expect(size).toHaveCSS("font-size", dock);
  (await fonts()).forEach((value, i) => expect(value / original[i]).toBeCloseTo(1.25));
  await page.goto("/hisn/introduction/1");
  await expect(size).toContainText("125%");
  (await fonts()).forEach((value, i) => expect(value / original[i]).toBeCloseTo(1.25));
});
