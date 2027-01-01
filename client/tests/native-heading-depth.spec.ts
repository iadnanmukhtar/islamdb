import {expect, test} from "@playwright/test";

test("Suyuti's original contents expand to numbered fourth-level topics", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  const section = {id:115300, level:2, h1:2, h2:1, title_en:"Rightly Guided Caliphs", count:7780};
  const caliph = {...section, id:114387, level:3, h3:1, title_en:"Abu Bakr al-Siddiq", count:700};
  const topic = {...caliph, id:114802, level:4, h4:2, title_en:"'Abdullah b. Salam", count:284,
    href:"/suyuti/original/2/1/1/2"};
  await page.route("**/reader/hadith/suyuti/outline/2*", route =>
    route.fulfill({json:{items:[section,caliph,topic]}}));
  await page.goto("/suyuti");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const toggle = (name: string) => page.getByRole("button", {name, exact:true}).click();
  await toggle("Show sections for chapter 2");
  await toggle("Show sections for section 2.1");
  const child = page.locator('#toc tr[data-level="4"]');
  await expect(child).toHaveCount(0);
  await toggle("Show sections for section 2.1.1");
  await expect(child).toContainText("S2.1.1.2");
  await expect(child.locator("a").first()).toHaveAttribute("href",topic.href);
  await page.setViewportSize({width:390,height:844});
  await expect(child).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390);
  await toggle("Hide sections for section 2.1");
  await expect(child).toHaveCount(0);
});
