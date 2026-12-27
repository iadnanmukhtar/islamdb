import { expect, test } from "@playwright/test";

const session = { uid: "installed", token: "islamdb1.installed", admin: false };
const profile = { uid: session.uid, name: "Test Reader" };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", {value: true});
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.route("**/api/v1/login/session", async route => {
    expect(await route.request().headerValue("authorization")).toBe("Bearer " + session.token);
    await route.fulfill({json: {user: profile}});
  });
});

for (const path of ["/about", "/quran", "/notebook/app", "/quran/notebook/app"]) {
  test("installed app restores before opening " + path + " and reuses the session on relaunch", async ({page}) => {
    let recoveries = 0;
    await page.route("**/api/v1/login/restore", async route => {
      recoveries++;
      expect(route.request().method()).toBe("POST");
      expect(await route.request().headerValue("authorization")).toBeNull();
      await route.fulfill({json: session});
    });
    await page.route("**/api/v1/notebook/drive", route => route.fulfill({json: {connected: true, migrated: true}}));
    await page.route("**/api/v1/notebook/cards", route => route.fulfill({json: {keys: [], notes: []}}));
    for (let launch = 0; launch < 2; launch++) {
      const checked = page.waitForResponse("**/api/v1/login/session");
      await page.goto(path);
      await checked;
      const ready = path.endsWith("/app") ? page.getByRole("textbox", {name: "Live Markdown note"})
        : page.getByRole("button", {name: "Profile menu"});
      await expect(ready).toBeVisible();
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem("islamdb-session")!))).toEqual(session);
      expect(recoveries).toBe(1);
    }
  });
}

test("an offline launch recovers in place after reconnecting and honors sign-out", async ({page}) => {
  let recoveries = 0;
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", {value: false, configurable: true}));
  await page.route("**/api/v1/login/restore", route => {
    recoveries++;
    return route.fulfill({json: session});
  });
  await page.goto("/about");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting", "");
  expect(recoveries).toBe(0);
  const reconnect = () => page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", {value: true});
    window.dispatchEvent(new Event("online"));
    return performance.timeOrigin;
  });
  const started = await reconnect();
  await expect(page.getByRole("button", {name: "Profile menu"})).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(started);
  await page.evaluate(() => localStorage.setItem("islamdb-session", "null"));
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting", "");
  await reconnect();
  await expect(page.getByRole("button", {name: "Sign in with Google"})).toBeVisible();
  expect(recoveries).toBe(1);
});

test("a sign-out while recovery is pending wins over the late response", async ({page}) => {
  await page.route("**/api/v1/login/restore", async route => {
    await page.evaluate(() => localStorage.setItem("islamdb-session", "null"));
    await route.fulfill({json: session});
  });
  await page.goto("/about");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting", "");
  expect(await page.evaluate(() => localStorage.getItem("islamdb-session"))).toBe("null");
});
