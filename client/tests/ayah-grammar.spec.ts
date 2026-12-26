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
    const sections = hero.locator(".ayah-irab");
    await expect(sections.first()).toBeVisible();
    await expect(hero.locator(".ayah-irab[open]")).toHaveCount(0);
    await sections.first().locator("summary").click();
    await expect(sections.first()).toHaveAttribute("open", "");
    if (!modal) {
      await expect(sections.locator("summary strong")).toHaveText(["الإعراب المختصر", "الإعراب المفصل", "الصرف", "الفوائد"]);
      await expect(sections.first()).toContainText("بدل مجرور");
      await sections.nth(1).locator("summary").click();
      await expect(sections.nth(1)).toContainText("نعت");
      await expect(sections.nth(1).locator("sup").first()).toBeVisible();
      await expect(table.locator("tbody tr")).toHaveCount(4);
      await expect(table.locator("tbody tr").last()).toContainText("مضاف إليه");
    }
    for (const scale of [1.2, 1]) {
      const sizes = await hero.evaluate((el, zoom) => {
        const tabs = el.querySelector<HTMLElement>(".ayah-tabs")!;
        tabs.style.setProperty("--chapter-font-scale", String(zoom));
        const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const text = tabs.querySelectorAll(".ayah-grammar td, .ayah-irab-plain, .ayah-irab .prose > p");
        const values = Array.from(text, node => parseFloat(getComputedStyle(node).fontSize));
        tabs.style.removeProperty("--chapter-font-scale");
        return { root, values };
      }, scale);
      for (const size of sizes.values) expect(size).toBeCloseTo(sizes.root * 1.25 * scale, 2);
    }
    expect(await table.evaluate(el => el.offsetWidth <= el.parentElement!.clientWidth + 1)).toBe(true);
    await sections.first().evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
    await page.screenshot({animations:"disabled",path:info.outputPath("grammar.png")});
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

test("Grammar preserves ranges and legacy Iʿrab links outside the Tafsir list", async ({request}) => {
  for (const path of ["/catalog/tafsir", "/reader/quran/settings/tafsirs"]) {
    const response = await request.get("/api/v1" + path);
    expect(response.ok()).toBe(true);
    const data = await response.json();
    const aliases = (data.books ?? data).map((book: {alias:string}) => book.alias);
    expect(aliases).toContain("irab-daas");
    expect(aliases).not.toContain("irab-al-quran");
  }
  const grammar = await request.get("/api/v1/reader/quran/ayah-study/3/132/grammar");
  expect((await grammar.json()).sections).toContainEqual(expect.objectContaining({range:"3:131–133"}));
  const passage = await request.get("/quran/tafsir/irab-al-quran/quran:1:2");
  expect(passage.ok()).toBe(true);
  expect(await passage.text()).toContain("نعت");
});
