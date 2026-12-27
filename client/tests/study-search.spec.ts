import { expect, test } from "@playwright/test";

// Exercise the sample generation without depending on the deployment status of the live index.
test.skip(!process.env.ISLAMDB_STUDY_SEARCH_TEST, "Requires the study search sample or a published index");
for (const [type, query] of [
  ["Grammar", "لام الجحود وينتصب المضارع بعدها"],
  ["Rhetoric", "لفاتت فائدة التقديم"],
  ["Qiraat", "السوسي عن أبي عمرو"],
  ["Gloss", "الطاعة مع الخضوع"],
  ["Abrogation", "بالموادعة"],
]) {
  test("Ayah Study result and destination for " + type, async ({ page }, info) => {
    const mobile = type === "Rhetoric";
    await page.setViewportSize({ width: mobile ? 390 : 1260, height: 850 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    const params = new URLSearchParams({ q: query, b: "study-" + type.toLowerCase(), limit: "4" });
    if (mobile) params.set("mode", "mushaf");
    await page.goto("/quran?" + params);
    const result = page.locator('[data-result-kind="ayah_study"]').first();
    await expect(result.locator(".ux-pill")).toHaveText([type]);
    await expect(result.locator("header a")).toHaveText(/^(?!Quran ).+ \d+:\d+/);
    const preview = result.locator(".search-result-source-preview");
    await expect(preview).toHaveCSS("font-family", /Hafs/);
    await expect(preview.locator(".quran-ayah-end-marker").first()).toHaveText(/۝[٠-٩]+/);
    await expect(result.locator(".search-result-excerpt mark").first()).toBeVisible();
    const link = result.locator(".search-result-reference a").first();
    await expect(link).not.toContainText(" · ");
    const target = new URL((await link.getAttribute("href"))!, page.url());
    const entry = target.searchParams.get("entry");
    expect(entry).toBeTruthy();
    await page.screenshot({ path: info.outputPath("result.png") });
    await link.click();
    const tabs = page.locator(mobile ? ".mushaf-study .ayah-tabs" : ".quran-study-hero .ayah-tabs").first();
    await expect(tabs.locator("[role=tab][aria-selected=true]")).toHaveText(type);
    const selected = tabs.locator('[data-study-entry="' + entry + '"]');
    await expect(selected).toBeVisible();
    if (await selected.evaluate((el) => el instanceof HTMLDetailsElement))
      await expect(selected).toHaveAttribute("open", "");
    await expect
      .poll(() => page.evaluate(() => CSS.highlights.get("ayah-study-match")?.size || 0))
      .toBeGreaterThan(0);
  });
}

test("Tafsir expands Ayah Study and can be narrowed to Grammar", async ({ page }, info) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran?" + new URLSearchParams({ q: "لام الجحود", b: "tafsir" }));
  await expect(page.locator("html[data-reader-starting]")).toHaveCount(0);
  const rail = page.locator(".search-results-filter-list");
  const group = rail.locator("details").filter({ hasText: "Ayah Study" }).last();
  await expect(group.getByText("Grammar", { exact: true })).toBeVisible();
  await expect(group.locator("input")).toHaveCount(5);
  await expect(group.locator("xpath=following-sibling::details[1]/summary")).toContainText("Tafsir Book Groups");
  await rail.screenshot({ path: info.outputPath("filters.png") });
  await group.getByText("Grammar", { exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.getAll("b").join() === "study-grammar");
  await expect(page.locator('[data-result-kind="ayah_study"]').first().locator(".ux-pill")).toHaveText(["Grammar"]);
  await rail.locator('input[value="tafsir"]').first().check();
  await expect(page).toHaveURL(url => url.searchParams.getAll("b").join() === "tafsir");
});
