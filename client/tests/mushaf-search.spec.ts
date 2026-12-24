import { expect, test } from "@playwright/test";

test("Fast Search shows bilingual Mushaf editions and opens the selected transmission", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/help/qiraat");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.getByRole("button", { name: "Search the library", exact: true }).first().click();
  const input = page.locator(".command-search-input:visible");
  await input.fill("Duri");
  const matches = page.locator('.command-search-match[href*="riwayah=duri-"]');
  await expect(matches).toHaveCount(2);
  await expect(matches.first()).toContainText("Mushaf al-Dūrī");
  await expect(matches.first()).toContainText("أَبِي عَمْرٍو");
  await input.fill("وَرْشٌ");
  const warsh = page.locator('.command-search-match[href*="riwayah=warsh"]');
  await expect(warsh).toContainText("مُصْحَفُ وَرْشٍ عَنْ نَافِعٍ");
  await input.fill("الدوري الكسائي");
  await expect(matches).toHaveCount(1);
  await matches.click();
  await expect(page.getByLabel("Mushaf Qiraat", { exact: true }).first()).toHaveAttribute("data-reading", "duri-kisai");
});
