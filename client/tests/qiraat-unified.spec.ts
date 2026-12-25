import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

test.use({hasTouch:true});

for (const view of ["Study", "Translations", "Mushaf Study", "Page"]) {
  test("Qiraat shares page 367 explanations in " + view, async ({page}, info) => {
    await page.setViewportSize({width: view === "Study" ? 1280 : 390,height:900});
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
    await openMushafPage(page, view === "Study" ? "/quran:26:1" : view === "Translations" ? "/quran/translations/quran:26:1" : "/quran/page/367");
    if (view === "Page") {
      await page.getByRole("button",{name:"10 Qira’at notes for page 367",exact:true}).first().click();
    } else {
      if (view === "Mushaf Study") {
        const trigger = page.getByLabel("More actions for Quran 26:1",{exact:true}).first();
        await trigger.evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
        await trigger.tap();
        await page.getByRole("menuitem",{name:"Study",exact:true}).tap();
      }
      await page.getByRole("tab",{name:"Qiraat",exact:true}).first().click();
    }
    const word = page.getByRole("button",{name:/الآية 1، الكلمة 1 /}).first();
    await expect(page.getByText("Word notes", {exact:true})).toHaveCount(0);
    await expect(word).toHaveCSS("flex-grow", "0");
    await word.click();
    const panel = word.locator("..").locator("..");
    await expect(panel.locator(".qiraat-excerpt")).toHaveCount(0);
    await expect(panel.getByText(/وإظهار نون/)).toHaveCount(1);
    await expect(panel).toContainText("باقي الرواة");
    await panel.screenshot({animations:"disabled",path:info.outputPath("unified.png")});
    if (view !== "Page") {
      await expect(page.locator(".qiraat-original")).toHaveCount(0);
      return;
    }
    await page.locator(".qiraat-original summary").click();
    await expect(page.locator(".qiraat-original a").first()).toHaveAttribute("href",/#page=375$/);
    const original = page.locator(".qiraat-original").first();
    await expect(original).toContainText("سكت أبو جعفر على حروفه");
    await expect(original).toContainText("المدغم الصغير");
  });
}

test("Warsh shows one word selector above audio with visual comparisons only", async ({page}, info) => {
  await page.setViewportSize({width:1280,height:1400});
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await openMushafPage(page, "/quran:83:7?riwayah=warsh");
  await page.getByRole("tab",{name:"Qiraat",exact:true}).first().click();
  const notes = page.locator(".qiraat-source");
  await expect(notes).toBeVisible();
  await notes.getByRole("button",{name:/الآية 7، الكلمة 4 /}).click();
  await expect(notes).toContainText("الإدغام الكبير");
  const audio = page.locator(".qiraat-source + .ayah-recitations");
  await expect(audio.locator(".riwayah-forms").first()).toContainText("Ḥafṣ");
  await expect(audio.locator(".riwayah-lines, .qiraat-excerpt, details")).toHaveCount(0);
  await expect(audio).not.toContainText("الإدغام الكبير");
  await notes.evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
  await page.screenshot({path:info.outputPath("warsh.png")});
});

test("Mushaf Study shows the same Warsh word detail on mobile", async ({page}, info) => {
  await page.setViewportSize({width:390,height:900});
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await openMushafPage(page,"/quran/page/588?riwayah=warsh");
  await page.getByLabel("More actions for Quran 83:7",{exact:true}).first().tap();
  await page.getByRole("menuitem",{name:"Study",exact:true}).tap();
  const modal = page.getByRole("dialog",{name:"Ayah study"});
  await modal.getByRole("tab",{name:"Qiraat",exact:true}).tap();
  const details = modal.locator(".qiraat-source");
  await details.getByRole("button",{name:/الآية 7، الكلمة 4 /}).tap();
  await expect(details).toBeVisible();
  await expect(details).toContainText("الإدغام الكبير");
  await expect(details.locator(".qiraat-excerpt")).toHaveCount(0);
  expect(await modal.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(modal.locator(".qiraat-original")).toHaveCount(0);
  await details.screenshot({path:info.outputPath("mobile.png")});
});
