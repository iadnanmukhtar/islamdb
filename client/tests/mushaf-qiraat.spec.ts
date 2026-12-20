import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

for (const width of [390, 700, 1280]) {
  test("Qira’at opens only the requested Mushaf page at " + width, async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.setViewportSize({ width, height: 900 });
    const requests: string[] = [];
    page.on("request", request => {
      const path = new URL(request.url()).pathname;
      if (path.includes("/mushaf-qiraat/")) requests.push(path.split("/").pop()!);
    });
    await openMushafPage(page, "/quran/page/3");
    const spread = width > 600;
    if (spread) await page.getByLabel("Open full-screen book").first().click();
    const reader = page.locator(spread ? ".quran-mushaf-book" : ".quran-mushaf-stream");
    await reader.getByLabel("Choose reciter").first().click({ trial: true });
    expect(requests).toEqual([]);
    for (const n of spread ? [4, 3] : [3]) {
      const button = reader.getByRole("button", { name: "10 Qira’at notes for page " + n, exact: true });
      await expect(button).toHaveText("10");
      await expect(button).toHaveCSS("font-weight", "400");
      await button.click();
      const dialog = page.getByRole("dialog", { name: "Qira’at · Page " + n });
      await expect(dialog).toContainText(n === 3 ? "وما يَخدَعُون" : "فتح الياء و كسر الجيم");
      await expect(dialog).toContainText(n === 3 ? "ص ١١" : "ص ١٢");
      await expect(dialog.locator("a")).toHaveCount(0);
      await page.keyboard.press("ArrowLeft");
      await expect(dialog).toBeVisible();
      if (n === 3) await page.keyboard.press("Escape");
      else await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toBeHidden();
      await expect(button).toBeFocused();
    }
    expect(requests).toEqual(spread ? ["4", "3"] : ["3"]);
  });
}
