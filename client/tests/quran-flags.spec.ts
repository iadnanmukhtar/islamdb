import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

for (const mobile of [false, true]) {
  test.describe(mobile ? "touch" : "desktop", () => {
    test.use({ hasTouch: mobile, viewport: { width: mobile ? 390 : 1050, height: 940 } });
    test("word and ayah flags persist independently through Practice", async ({ page }) => {
      await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
      await openMushafPage(page, "/quran/page/1");
      const word = page.locator('[data-flag-ref="1:2:3"]').first();
      const marker = page.locator('.ayah-marker').nth(1);
      if (mobile) await word.tap();
      else await word.hover();
      const flag = page.getByRole("button", { name: "Flag word", exact: true });
      if (mobile) await flag.tap();
      else await flag.click();
      await expect(word).toHaveAttribute("data-flagged", "true");
      await expect(page.locator(".quran-mushaf-word[data-flagged]")).toHaveCount(1);
      await marker.click();
      await page.getByRole("menuitem", { name: "Flag ayah", exact: true }).click();
      await expect(marker.locator("[data-flagged]")).toHaveCount(1);
      await openMushafPage(page, "/quran/page/1?memorize");
      await expect(word).toHaveAttribute("data-flagged", "true");
      await expect(page.locator('[aria-label="Toggle ayah 1:2"]').first()).toHaveAttribute("data-flagged", "true");
      await expect(word).toHaveCSS("color", "rgba(0, 0, 0, 0)");
      await word.click();
      await page.getByRole("button", { name: "Unflag word" }).click();
      await expect(word).not.toHaveAttribute("data-flagged");
      await openMushafPage(page, "/quran/page/1");
      await marker.click();
      await page.getByRole("menuitem", { name: "Unflag ayah" }).click();
      await expect(marker.locator("[data-flagged]")).toHaveCount(0);
    });
  });
}

test("signed-in flags migrate once and sync additions and removals between browsers", async ({ browser }) => {
  const profile = new Set(["1:3"]);
  const endpoint = "**/api/v1/user-settings/quran-flags";
  async function device(phone: boolean) {
    const page = await browser.newPage({ hasTouch: phone, viewport: { width: phone ? 390 : 1050, height: 940 } });
    await page.addInitScript(mobile => {
      sessionStorage.setItem("sunnah-seen", "1");
      localStorage.setItem("islamdb-session", JSON.stringify({ uid: "reader", token: "fixture" }));
      localStorage.setItem("quran-flags:guest", JSON.stringify(["1:4"]));
      if (!mobile && !localStorage.getItem("quran-flags:user:reader"))
        localStorage.setItem("quran-flags:user:reader", JSON.stringify(["1:2:3", "1:2"]));
    }, phone);
    await page.route("**/api/v1/login/session", r => r.fulfill({ json: { user: { uid: "reader" } } }));
    await page.route(endpoint, route => {
      expect(route.request().headers().authorization).toBe("Bearer fixture");
      const update = route.request().postDataJSON();
      for (const ref of update?.add ?? []) profile.add(ref);
      for (const ref of update?.remove ?? []) profile.delete(ref);
      return route.fulfill({ json: { flags: [...profile] } });
    });
    await openMushafPage(page, "/quran/page/1");
    return page;
  }

  const desktop = await device(false);
  await expect(desktop.locator(".ayah-marker [data-flagged]")).toHaveCount(2);
  expect([...profile].sort()).toEqual(["1:2", "1:2:3", "1:3"]);
  const phone = await device(true);
  const word = '[data-flag-ref="1:2:3"]';
  await expect(phone.locator(word)).toHaveAttribute("data-flagged", "true");
  await expect(phone.locator(".ayah-marker [data-flagged]")).toHaveCount(2);
  await phone.locator(word).tap();
  await phone.getByRole("button", { name: "Unflag word" }).tap();
  await expect.poll(() => profile.has("1:2:3")).toBe(false);
  await phone.locator(".ayah-marker").nth(1).tap();
  await phone.getByRole("menuitem", { name: "Unflag ayah" }).tap();
  await expect.poll(() => profile.has("1:2")).toBe(false);
  await desktop.reload();
  await expect(desktop.locator(".ayah-marker [data-flagged]")).toHaveCount(1);
  await expect(desktop.locator(word)).not.toHaveAttribute("data-flagged");
  expect([...profile]).toEqual(["1:3"]);

  // A failed write must be retried without restoring a stale snapshot.
  await desktop.route(endpoint, route => route.abort(), { times: 1 });
  await desktop.locator(word).hover();
  await desktop.getByRole("button", { name: "Flag word", exact: true }).click();
  await expect(desktop.locator(word)).toHaveAttribute("data-flagged", "true");
  profile.add("1:6");
  await desktop.reload();
  await expect.poll(() => [...profile].sort()).toEqual(["1:2:3", "1:3", "1:6"]);
  await phone.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(phone.locator(word)).toHaveAttribute("data-flagged", "true");
  await desktop.close();
  await phone.close();
});
