import { expect, test } from "@playwright/test";
import variants from "../src/features/help/riwayah-index.json" with { type: "json" };

for (const width of [390, 1050]) {
  test(
    "Qiraat comparison search, scrolling and Mushaf links at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 820 });
      await page.addInitScript(() =>
        sessionStorage.setItem("sunnah-seen", "1"),
      );
      await page.goto("/help/riwayat");
      const table = page.locator(".riwayat-index");
      const rows = table.locator("tbody tr");
      const search = table.getByRole("searchbox");
      await expect(rows).toHaveCount(50);
      await rows.last().scrollIntoViewIfNeeded();
      await expect(rows).toHaveCount(100);
      // Jump to the end on consecutive frames, without waiting for a
      // previous boundary to leave the viewport.
      for (let count = 100; count < 300; count += 50) {
        await rows
          .last()
          .evaluate((row) => row.scrollIntoView({ behavior: "instant" }));
        await page.waitForFunction(
          (n) =>
            document.querySelectorAll(".riwayat-index tbody tr").length > n,
          count,
          { timeout: 4000 },
        );
      }
      await search.fill("مالك");
      await expect(rows.first().locator("strong")).toHaveText("1:4");
      await search.fill("٢ : ٢٦٠");
      await expect(rows).toHaveCount(
        variants.filter((r) => r.ref.startsWith("2:260:")).length,
      );
      await expect(table).not.toContainText(/draft|\*/i);
      await search.fill("٢:٣٧");
      await table.getByLabel("Qiraat").selectOption("qunbul");
      const first = rows.first();
      for (const [column, id] of [
        [2, "hafs"],
        [3, "qunbul"],
      ] as const) {
        const link = first.locator("td:nth-child(" + column + ") a");
        await expect(link).toHaveCSS("text-decoration-line", "none");
        await expect(link).toHaveAttribute(
          "href",
          "/quran/page/6?riwayah=" + id + "&ayah=2:37",
        );
      }
      await first.locator("td:nth-child(3) a").click();
      await expect(
        page.locator('[data-ayah="2:37"].quran-study-selected').first(),
      ).toBeVisible();
    },
  );
}

test("Help leads to the ten readings and back from the comparison", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/help");
  await page.locator('main a[href="/help/qiraat"]').click();
  await expect(page.locator(".qiraat-guide dt")).toHaveCount(10);
  await expect(page.locator(".qiraat-guide dd").first()).toHaveText("Ḥafṣ · Shuʿbah");
  await page.locator(".qiraat-guide section").first().getByRole("link").click();
  await expect(page).toHaveURL(/\/help\/riwayat$/);
  await page.locator('.help-breadcrumb a[href="/help/qiraat"]').click();
  await page.reload();
  await expect(page.locator(".qiraat-guide dd")).toHaveCount(10);
});
