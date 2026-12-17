import { expect, test } from "@playwright/test";

for (const delayed of [false, true]) {
  test(`Riyad keeps chapter links when edit mode starts with a ${delayed ? "delayed" : "ready"} session`, async ({ page }) => {
    await page.setViewportSize({ width: delayed ? 900 : 1280, height: 850 });
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "admin-fixture", token: "fixture" }));
      localStorage.setItem("hadithdb_edit_mode", "1");
    });
    let release!: () => void;
    const ready = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/v1/login/session", async route => {
      if (delayed) await ready;
      await route.fulfill({ json: { user: { uid: "admin-fixture", admin: true, name: "Test Reader" } } });
    });
    await page.goto("/riyad", { waitUntil: "domcontentloaded" });
    const chapter = page.locator('#toc td[lang="en"] a[href="/riyad/0.01"]');
    if (delayed) await expect(chapter).toBeVisible();
    release();
    await expect(page.locator('#toc td[lang="en"] .inline-source a[href="/riyad/0.01"]')).toBeVisible();
    await expect(chapter).toHaveCount(1);
    await expect(page.getByText("Unable to open this page")).toHaveCount(0);
  });
}
