import { expect, test, type Locator } from "@playwright/test";
import { openMushafPage } from "./page-turn";

async function cardStyle(card: Locator) {
  return card.evaluate(el => {
    const { backgroundColor, border, borderRadius, padding } = getComputedStyle(el);
    return { backgroundColor, border, borderRadius, padding };
  });
}

test("Ayah Study shares Grammar colors and related ayah cards", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await openMushafPage(page, "/quran:2:234");
  const study = page.locator(".ayah-tabs").first();
  const select = (name: string) => study.getByRole("tab", { name }).click();
  await select("Grammar");
  const background = await study.locator(".ayah-grammar thead").evaluate(el => getComputedStyle(el).backgroundColor);
  const ink = await study.locator(".ayah-grammar th").first().evaluate(el => getComputedStyle(el).color);
  for (const tab of ["Abrogation", "Rhetoric"]) {
    await select(tab);
    const summary = study.locator("details[open] summary").first();
    await expect(summary).toHaveCSS("background-color", background);
    await expect(summary.locator("strong")).toHaveCSS("color", ink);
  }
  for (const tab of ["Gloss", "Qiraat"]) {
    await select(tab);
    const buttons = study.locator(".study-word-selector button");
    await buttons.nth(1).click();
    await expect(buttons.nth(1)).toHaveAttribute("aria-pressed", "true");
    for (const button of [buttons.first(), buttons.nth(1)]) {
      await expect(button).toHaveCSS("background-color", background);
      await expect(button).toHaveCSS("color", ink);
    }
  }
  await select("Similar");
  const card = study.locator(".quran-related-ayah").first();
  const original = await cardStyle(card);
  await select("Mutashabihat");
  await study.locator(".quran-related-matches summary").first().click();
  expect(await cardStyle(card)).toEqual(original);
});
