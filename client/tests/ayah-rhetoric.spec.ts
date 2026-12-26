import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

for (const modal of [false, true]) {
  test("Rhetoric disclosures in " + (modal ? "Mushaf Study" : "Quran Study"), async ({page}, info) => {
    await page.setViewportSize({ width: modal ? 390 : 1280, height: 900 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    const requests: string[] = [];
    page.on("request", req => { if (req.url().includes("/ayah-study/1/5/rhetoric")) requests.push(req.url()); });
    await openMushafPage(page, modal ? "/quran/page/1" : "/quran:1:5");
    if (modal) {
      await page.getByLabel("Ayah actions for Quran 1:5", {exact:true}).first().click();
      await page.getByRole("menuitem", {name:"Study", exact:true}).click();
    }
    const tabs = page.locator(modal ? ".mushaf-study .ayah-tabs" : ".quran-study-hero .ayah-tabs").first();
    const tab = tabs.getByRole("tab", {name:"Rhetoric"});
    await expect(tab).toBeVisible();
    expect(requests).toHaveLength(0);
    await tab.click();
    const summaries = tabs.locator("summary");
    await expect(summaries.first()).toContainText("البلاغة · الجدول في إعراب القرآن الكريم");
    await expect(summaries.first()).toContainText("محمود صافي");
    await expect(summaries.nth(1)).toContainText("ابن جماعة");
    await expect(tabs.locator("details").first()).toHaveAttribute("open", "");
    await expect(tabs.locator("details[open]")).toHaveCount(1);
    await expect(summaries.first().locator(".bi-chevron-left")).toBeVisible();
    await tab.evaluate(el => el.scrollIntoView({block:"center", behavior:"instant"}));
    await page.screenshot({path:info.outputPath("rhetoric.png")});
    await summaries.nth(1).click();
    await expect(tabs.locator("details[open]")).toHaveCount(2);
    await summaries.first().press("Enter");
    await expect(tabs.locator("details[open]")).toHaveCount(1);
    expect(await tabs.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await tabs.getByRole("tab", {name:"Grammar"}).click();
    await expect(tabs.locator(".ayah-grammar")).toBeVisible();
    await expect(tabs.locator("summary").filter({hasText:"البلاغة"})).toHaveCount(0);
  });
}

test("Rhetoric is absent without matching notes", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await openMushafPage(page, "/quran:10:7");
  const tabs = page.locator(".quran-study-hero .ayah-tabs").first();
  await expect(tabs.getByRole("tab", {name:"Gloss"})).toBeVisible();
  await expect(tabs.getByRole("tab", {name:"Rhetoric"})).toHaveCount(0);
});

test("Rhetoric opens when only al-Jadwal is available", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await openMushafPage(page, "/quran:2:43");
  const tabs = page.locator(".quran-study-hero .ayah-tabs").first();
  await tabs.getByRole("tab", {name:"Rhetoric"}).click();
  await expect(tabs.locator("details")).toHaveCount(1);
  await expect(tabs.locator("details[open] .prose")).toBeVisible();
  await expect(tabs.locator("summary")).toContainText("محمود صافي");
});

test("Al-Jadwal retains its range and footnote in Rhetoric", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await openMushafPage(page, "/quran:20:21");
  const tabs = page.locator(".quran-study-hero .ayah-tabs").first();
  await tabs.getByRole("tab", {name:"Rhetoric"}).click();
  const section = tabs.locator("details[open]").first();
  await expect(section.locator("summary bdi")).toHaveText("20:21–24");
  await expect(section.locator("sup").first()).toBeVisible();
  await expect(section).toContainText("وهو نعت لمنعوت محذوف");
});
