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
      {id:1, name:"Ḥafṣ ʿan ʿĀṣim", arabic:"حفص عن عاصم", images:["/favicon.ico"]},
      {id:20, name:"Al-Dūrī ʿan Abī ʿAmr", arabic:"دوري أبي عمرو", images:["/favicon.ico"]},
    ]}});
  });
  await page.goto("/quran:2:3?flush");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const trigger = page.locator(".recitations-trigger");
  await expect(trigger).toBeVisible();
  expect(loads).toBe(0);
  await trigger.click();
  const dialog = page.locator(".recitations-dialog");
  await expect(dialog.locator("img")).toHaveCount(2);
  await expect(dialog.getByRole("button", {name:"Play al-Dūrī ʿan Abī ʿAmr",exact:true})).toContainText("al-Dūrī");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
