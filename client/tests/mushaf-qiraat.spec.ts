import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

for (const width of [390, 700, 1280]) {
  test("Qira’at opens only the requested Mushaf page at " + width, async ({ page }, info) => {
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.setViewportSize({ width, height: 900 });
    const ranges: string[] = [];
    const requests: string[] = [];
    page.on("request", request => {
      const path = new URL(request.url()).pathname;
      if (path.includes("/quran/qiraat/")) ranges.push(path.split("/qiraat/")[1]);
      if (path.includes("/mushaf-qiraat/")) requests.push(path.split("/").pop()!);
    });
    await openMushafPage(page, "/quran/page/3");
    const spread = width > 600;
    if (spread) await page.getByLabel("Open full-screen book").first().click();
    const reader = page.locator(spread ? ".quran-mushaf-book" : ".quran-mushaf-stream");
    await reader.getByLabel("Choose reciter").first().click({ trial: true });
    expect(ranges).toEqual([]);
    for (const n of spread ? [4, 3] : [3]) {
      const button = reader.getByRole("button", { name: "10 Qira’at notes for page " + n, exact: true });
      await expect(button).toHaveText("10");
      await expect(button).toHaveCSS("font-weight", "400");
      await button.click();
      const dialog = page.getByRole("dialog", { name: "Qira’at · Page " + n });
      await expect(dialog.getByRole("tab")).toHaveCount(0);
      await expect(dialog.locator("a")).toHaveCount(0);
      const headings = dialog.getByRole("heading", {level: 3});
      await expect(headings.first()).toHaveText(n === 3 ? "2:6" : "2:17");
      await expect(headings.last()).toHaveText(n === 3 ? "2:16" : "2:24");
      if (n === 3) {
        await dialog.screenshot({path: info.outputPath("rules.png")});
        const first = dialog.locator(".ayah-qiraat").first();
        await expect(first).toContainText("هِشَامٌ عَنِ ابْنِ عَامِرٍ");
        await first.locator("button.btn").nth(1).click();
        await expect(first).toContainText("يَعْقُوبُ");
      }
      await page.keyboard.press("ArrowLeft");
      await expect(dialog).toBeVisible();
      if (n === 3) await page.keyboard.press("Escape");
      else await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toBeHidden();
      await expect(button).toBeFocused();
    }
    expect(ranges).toEqual(spread ? ["2/17/24", "2/6/16"] : ["2/6/16"]);
    expect(requests).toEqual([]);
  });
}

test("Word rules keep the surah for each ayah on page 604", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await openMushafPage(page, "/quran/page/604");
  await page.getByRole("button", { name: "10 Qira’at notes for page 604", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Qira’at · Page 604" });
  await expect(dialog.getByRole("heading", { level: 3 })).toHaveText([
    "112:1", "112:4", "113:1", "113:3", "113:5", "114:1", "114:2", "114:3", "114:5", "114:6",
  ]);
});
