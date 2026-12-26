import { expect, test } from "@playwright/test";
import { readerArticleCase } from "../src/shared/article-prefix.server";

test("rendered prefixes are lowercase without rewriting source data", () => {
  const html = '<a href="/Al-Test">Al-Fātiḥah</a><script>"Al-Test"</script><textarea>Al-Test</textarea>';
  expect(readerArticleCase(html)).toBe(html.replace("Al-Fātiḥah", "al-Fātiḥah"));
});

test("single ayah opens expanded scripts on demand and keeps dynamic labels lowercase", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  let loads = 0;
  await page.route("**/reader/quran/recitations/2/3", route => {
    loads++;
    return route.fulfill({json: {source:"https://www.nquran.com/", entries:[
      {id:1, name:"Ḥafṣ ʿan ʿĀṣim", arabic:"حفص عن عاصم", images:["/favicon.ico", "/favicon.ico"]},
      {id:20, name:"Al-Dūrī ʿan Abī ʿAmr", arabic:"دوري أبي عمرو", images:["/favicon.ico"]},
    ]}});
  });
  await page.goto("/quran:2:3?flush");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const trigger = page.getByRole("tab", {name: "Qiraat"});
  await expect(trigger).toBeVisible();
  expect(loads).toBe(0);
  await trigger.click();
  const panel = page.locator(".ayah-tabs [role=tabpanel]");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  const filter = panel.getByRole("combobox", {name:"Filter Qiraat"});
  await expect(filter).toHaveValue("changes");
  await filter.selectOption("all");
  await expect(panel.locator(".recitation")).toHaveCount(20);
  const strips = panel.locator(".recitation img");
  await expect(strips).toHaveCount(2);
  await expect(strips.last()).toBeVisible();
  const [top, bottom] = await strips.evaluateAll(images => images.map(i => i.getBoundingClientRect()));
  expect(bottom.top).toBe(top.bottom);
  expect(bottom.left).toBe(top.left);
  await expect(panel.locator(".recitation details")).toHaveCount(0);
  await expect(panel).not.toContainText("View script");
  await expect(panel.getByRole("button", {name:"Play al-Dūrī ʿan Abī ʿAmr",exact:true} )).toBeEnabled();
  await expect(panel.locator('a[href*="nquran.com"]')).toHaveCount(0);
  const heading = panel.locator(".recitation-heading").first();
  const play = heading.getByRole("button", {name: /^Play /});
  const stop = heading.getByRole("button", {name: /^Stop /});
  await expect(play).toHaveText("");
  await expect(stop).toHaveText("");
  await expect(stop).toBeDisabled();
  await expect(heading.getByRole("progressbar")).toBeVisible();
  await heading.locator(".recitation-toggle").click();
  await expect(stop).toHaveCount(0);
  await expect(play).toBeVisible();
  await trigger.click();
  await expect(panel).toBeHidden();
});

test("hero tabs keep related ayat and readings inline", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran:2:3?flush");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const hero = page.locator(".ayah-tabs");
  const tabs = hero.getByRole("tab");
  await expect(tabs).toHaveText([/^Similar\s*\d*$/, /Mutashabihat/, "Qiraat", "Gloss", "Grammar", "Rhetoric"]);
  await expect(tabs.locator(".bi")).toHaveCount(6);
  await tabs.first().click();
  await expect(hero.locator(".quran-related-ayah").first()).toBeVisible();
  await tabs.first().press("ArrowRight");
  await expect(hero.locator(".quran-related-phrase").first()).toBeVisible();
  await hero.getByRole("tab", {name:"Qiraat"}).click();
  await expect(hero.locator(".ayah-qiraat")).toBeVisible();
  await expect(hero.locator('a[href*="surahquran.com"]')).toHaveCount(0);
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("Study word selection opens Qiraat and filtering keeps the selected edition", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.goto("/quran:1:4?riwayah=khalaf-hamzah");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const hero = page.locator(".quran-study-hero");
  await hero.getByRole("tab", {name:/^Similar\s*\d*$/}).waitFor();
  await hero.locator(".arabic [data-riwayah-layer]").first().click();
  await expect(hero.locator(".recitation-rule[data-selected] .riwayah-forms")).toContainText("Ḥafṣ");
  await expect(hero.getByRole("combobox",{name:"Filter Qiraat"})).toHaveValue("changes");
  await expect(hero.locator(".recitation")).toHaveCount(12);
  await hero.locator(".recitation-toggle").nth(1).click();
  await expect(hero.locator(".recitation-toggle").first()).toContainText("Khalaf");
  await expect(page).toHaveURL(/riwayah=khalaf-hamzah/);
});

test("No indexed changes keeps the list empty and all recordings accessible", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.route("**/reader/quran/reading-differences/2/3", r => r.fulfill({json:{}}));
  await page.goto("/quran:2:3");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.getByRole("tab",{name:"Qiraat"}).first().click();
  const panel = page.locator(".ayah-recitations").first();
  await expect(panel).toContainText("No differences indexed");
  await expect(panel.locator(".recitation")).toHaveCount(0);
  await expect(page.locator(".qiraat-source .ayah-qiraat").first()).toBeVisible();
  await panel.locator("select").selectOption("all");
  await expect(panel.locator(".recitation-toggle").first()).toContainText("Ḥafṣ");
  await expect(panel.locator(".recitation").nth(19)).toBeVisible();
  await panel.locator("select").selectOption("changes");
  await expect(panel.locator(".recitation")).toHaveCount(0);
});
