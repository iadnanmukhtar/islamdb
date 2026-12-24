import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

test.use({hasTouch:true});

for (const modal of [false, true]) {
  test("Grammar and Qiraat in " + (modal ? "Mushaf Study" : "Quran Study"), async ({page}, info) => {
    await page.setViewportSize({ width: modal ? 390 : 1280, height: 900 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await openMushafPage(page, modal ? "/quran/page/10" : "/quran:1:2");
    if (modal) {
      const trigger = page.getByLabel("More actions for Quran 2:67", {exact:true}).first();
      await trigger.evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
      await trigger.tap();
      await page.getByRole("menuitem", {name:"Study", exact:true}).tap();
    }
    const hero = page.locator(modal ? ".mushaf-study .quran-study-hero" : ".quran-study-hero").first();
    await hero.getByRole("tab", {name:"Grammar"}).click();
    const table = hero.locator(".ayah-grammar");
    await expect(table).toBeVisible();
    if (!modal) {
      await expect(table.locator("tbody tr")).toHaveCount(4);
      await expect(table.locator("tbody tr").last()).toContainText("مضاف إليه");
    }
    expect(await table.evaluate(el => el.offsetWidth <= el.parentElement!.clientWidth + 1)).toBe(true);
    await hero.locator(".ayah-tabs").screenshot({animations:"disabled",path:info.outputPath("grammar.png")});
    if (modal) {
      await hero.getByRole("tab", {name:"Qiraat"}).click();
      const buttons = hero.locator(".ayah-qiraat button[aria-pressed]");
      await buttons.nth(1).click();
      await expect(buttons.nth(1)).toHaveAttribute("aria-pressed", "true");
      await expect(buttons.first()).toHaveAttribute("aria-pressed", "false");
      await buttons.first().locator("..").screenshot({animations:"disabled",path:info.outputPath("buttons.png")});
    }
  });
}

test("Grammar preserves long ayahs and split words", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  for (const [ref,count] of [["2:255",50],["21:100",7]] as const) {
    await page.goto("/quran:" + ref, {waitUntil:"domcontentloaded"});
    await page.getByRole("tab", {name:"Grammar"}).first().click();
    await expect(page.locator(".ayah-grammar tbody tr")).toHaveCount(count);
  }
});
