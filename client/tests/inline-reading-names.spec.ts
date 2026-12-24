import { expect, test } from "@playwright/test";
import { editMode } from "./editor-session";

test.beforeEach(async ({page}) => {
  await editMode(page);
  await page.route("**/api/v1/admin/content/**", route => route.fulfill({ status: 400, json: { error: "Unexpected edit" } }));
});

for (const width of [390, 1280]) {
  test("Inline names in catalog and selector at " + width, async ({page}, info) => {
    await page.setViewportSize({width, height: 850});
    await page.goto("/books?mushaf");
    const card = page.locator(".book-catalog-entry").filter({hasText:"Warsh"}).first();
    await expect(card.locator(".inline-source-pencil")).toHaveCount(2);
    await page.route("**/api/v1/admin/content/book/*", r => r.fulfill({json:{fields:{name:"مُصْحَفُ وَرْشٍ عَنْ نَافِعٍ"}}}));
    await card.getByLabel("Edit Arabic name").click();
    await expect(card.getByRole("textbox")).toHaveAttribute("dir","rtl");
    await card.screenshot({path: info.outputPath("book.png")});
    await card.getByLabel("Cancel").click();
    await page.goto("/books?tafsir");
    await expect(page.locator(".book-catalog-entry").filter({hasText:"Quran Dictionary"}).locator(".inline-source-pencil")).toHaveCount(2);
    await page.goto("/quran/page/1");
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.getByLabel("Mushaf Qiraat",{exact:true}).first().click();
    const panel = page.locator(".reading-picker:visible");
    await panel.getByRole("searchbox").fill("Warsh");
    await expect(panel.locator(".inline-source-pencil")).toHaveCount(6);
    let changes;
    await page.route("**/api/v1/admin/content/reading/narrator-warsh", route => {
      if (route.request().method() === "PATCH") {
        changes = route.request().postDataJSON().changes;
        return route.fulfill({json:{saved:true,cacheTags:["quran:reading-names"]}});
      }
      return route.fulfill({json:{fields:{name_en:"Warsh",arabic:"وَرْشٌ"}}});
    });
    await panel.getByLabel("Edit English narrator name").click();
    await panel.getByRole("textbox").fill("Warsh test");
    await panel.screenshot({path: info.outputPath("selector.png")});
    await panel.getByLabel("Save",{exact:true}).click();
    await expect.poll(()=>changes).toEqual([{field:"name_en",original:"Warsh",value:"Warsh test"}]);
    await expect(page).not.toHaveURL(/riwayah=warsh/);
  });
}

test("Audio transmissions and seven stored Manzils use inline titles", async ({page},info) => {
  await page.goto("/quran:1:4");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.getByRole("tab",{name:"Qiraat"}).first().click();
  const row = page.locator(".recitation-heading").first();
  await expect(row.locator(".inline-source-pencil")).toHaveCount(2);
  await page.route("**/api/v1/admin/content/reading/audio-1", route => route.fulfill({json:{fields:{arabic:"حَفْصٌ عَنْ عَاصِمٍ"}}}));
  await row.getByLabel("Edit Arabic audio name").click();
  await expect(row.getByRole("textbox")).toBeVisible();
  await row.screenshot({path:info.outputPath("audio.png")});
  await row.getByLabel("Cancel").click();
  await page.goto("/quran?toc=manzils");
  const table = page.locator("#toc-manzils");
  await expect(table.locator("td:first-child .inline-source-pencil")).toHaveCount(7);
  await expect(table.locator("td:last-child .inline-source-pencil")).toHaveCount(7);
  await table.locator("tr").first().screenshot({path:info.outputPath("manzil.png")});
});
