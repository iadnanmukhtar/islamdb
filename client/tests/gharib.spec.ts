import { test, expect } from "@playwright/test";
import { openMushafPage } from "./page-turn";

test.use({hasTouch:true});
for (const mushaf of [false, true]) {
  test("Gharib sources and lemma links in " + (mushaf ? "Mushaf" : "Study"), async ({page}, info) => {
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.setViewportSize({width: mushaf ? 390 : 1200, height: 900});
    await openMushafPage(page, mushaf ? "/quran/page/42" : "/quran:2:255");
    if (mushaf) {
      const trigger = page.getByLabel("Ayah actions for Quran 2:255", {exact:true}).first();
      await trigger.evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
      await trigger.tap();
      await page.getByRole("menuitem",{name:"Study",exact:true}).click();
    }
    await page.getByRole("tab",{name:"Gloss", exact:true}).first().click();
    const list = page.locator(".ayah-tabs .gharib-list").first();
    await expect(list).toContainText("السراج");
    await expect(list).toContainText("يعلم ما بين أيديهم وما خلفهم");
    await list.getByRole("button",{name:"الْقَيُّومُ"}).click();
    await expect(list.locator("article")).toHaveCount(1);
    await expect(list.locator("details")).toHaveCount(0);
    await expect(list.locator("small:visible")).toHaveCount(3);
    await expect(list.locator("strong a").first()).toHaveCSS("text-decoration-line", "none");
    await expect(list.getByText(/ابن الهائم/)).toBeVisible();
    await list.screenshot({path: info.outputPath("study.png")});
    if (!mushaf) {
      await list.locator("a").first().click();
      const dictionary = page.locator(".dictionary-page .gharib-list").first();
      await expect(dictionary).toContainText("20:111");
      await dictionary.getByRole("button",{name:"3:2"}).click();
      await expect(dictionary.getByRole("button",{name:"3:2"})).toHaveAttribute("aria-pressed","true");
      await expect(dictionary.locator("small:visible")).toHaveCount(2);
      await dictionary.screenshot({path: info.outputPath("dictionary.png")});
    }
  });
}

test("Retired tafsir opens Study and lookup starts at the selected ayah", async ({page},info) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await openMushafPage(page,"/quran/tafsir/khadiri/quran:3:2");
  await expect(page).toHaveURL(/quran:3:2/);
  await page.locator('.quran-study-hero [data-dictionary-word="القيوم"]').first().press("Enter");
  const lookup = page.locator(".dictionary-modal .gharib-list");
  await expect(lookup.getByRole("button",{name:"3:2"})).toHaveAttribute("aria-pressed","true");
  await expect(lookup.locator("small:visible")).toHaveCount(2);
  await lookup.screenshot({path:info.outputPath("lookup.png")});
});
