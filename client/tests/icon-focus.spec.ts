import { expect, test } from "@playwright/test";

test("Tab skips icons and follows visible labels after resizing", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.setViewportSize({width: 390, height: 740});
  await page.goto("/quran/2/1");
  const sun = page.locator(".sunnah-trigger");
  const search = page.locator(".site-search-trigger");
  const navigate = page.getByRole("button", {name:"Navigate Quran", exact:true});
  await expect(sun).toBeVisible();
  for (const icon of [sun, search, navigate, page.locator(".site-account-trigger"),
    page.locator(".unlocked-mast [aria-controls=offcanvas-topnav]"), page.locator(".reading-controls [rel=next]")]) {
    await expect(icon).toHaveJSProperty("tabIndex", -1);
  }
  await page.locator(".unlocked-brand").focus();
  await page.keyboard.press("Tab");
  const reading = page.getByRole("button", {name:"Mushaf Qiraat"});
  await expect(reading).toBeFocused();
  await expect(reading).not.toHaveCSS("outline-style", "none");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Quran script", {exact:true})).toBeFocused();

  await sun.click();
  const dialog = page.locator("#sunnah-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".btn-close")).toHaveJSProperty("tabIndex", -1);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(sun).toHaveCSS("outline-style", "none");
  await expect(sun).toHaveCSS("box-shadow", "none");
  // Keyboard dismissal may restore native focus to the icon that opened the drawer.
  await navigate.click();
  await expect(page.locator("#quran-navigation-rail.show")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#quran-navigation-title")).toBeHidden();
  await expect(navigate).toHaveCSS("outline-style", "none");
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.evaluate(() => window.scrollBy({top: 150, behavior:"instant"}));
  await expect(page.locator(".site-section-nav")).toHaveCSS("opacity", "0");
  await expect(page.locator(".site-section-nav")).toHaveCSS("opacity", "1");
  await page.setViewportSize({width:1280, height:740});
  await expect(search).toHaveJSProperty("tabIndex", 0);
  await expect(navigate).toHaveJSProperty("tabIndex", 0);
  await search.focus();
  await page.keyboard.press("Tab");
  await expect(navigate).toBeFocused();
  await expect(sun).toHaveJSProperty("tabIndex", -1);
});
