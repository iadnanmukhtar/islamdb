import { expect, test } from "@playwright/test";

// These tests intercept the account API, including requests after the first load.
test.use({serviceWorkers: "block"});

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

test("recovers after temporary failures without waiting for another network change", async ({page}) => {
  let recoveries = 0, checks = 0;
  await page.route("**/api/v1/login/restore", route => ++recoveries === 1
    ? route.fulfill({status: 503}) : route.fulfill({json: session}));
  await page.route("**/api/v1/login/session", route => ++checks === 1
    ? route.fulfill({json: {}}) : route.fallback());
  await page.goto("/about");
  await expect(page.getByRole("button", {name: "Profile menu"})).toBeVisible({timeout: 12000});
  expect({recoveries, checks}).toEqual({recoveries: 2, checks: 2});
});

test("damaged storage can be recovered even when persistent writes are blocked", async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem("islamdb-session", "{broken");
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === "islamdb-session" && this === localStorage) throw new DOMException("Full", "QuotaExceededError");
      return write.call(this, key, value);
    };
  });
  let recoveries = 0;
  await page.route("**/api/v1/login/restore", route => {
    recoveries++;
    return route.fulfill({json: session});
  });
  await page.goto("/about");
  await expect(page.getByRole("button", {name: "Profile menu"})).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", {name: "Profile menu"})).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("islamdb-session")!))).toEqual(session);
  expect(recoveries).toBe(1);
});

test("returning to an open app detects revocation without restoring a signed-out account", async ({page}) => {
  let recoveries = 0;
  await page.route("**/api/v1/login/restore", route => {
    recoveries++;
    return route.fulfill({json: session});
  });
  await page.goto("/about");
  await expect(page.getByRole("button", {name: "Profile menu"})).toBeVisible();
  await page.route("**/api/v1/login/session", route => route.fulfill({json: {user: null, loggedIn: false}}));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByRole("button", {name: "Sign in with Google"})).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  expect(await page.evaluate(() => localStorage.getItem("islamdb-session"))).toBe("null");
  expect(recoveries).toBe(1);
});

test("a newer account takes precedence over an in-flight recovery", async ({page}) => {
  await page.route("**/api/v1/login/restore", async route => {
    await page.evaluate(s => localStorage.setItem("islamdb-session", JSON.stringify(s)), session);
    await route.fulfill({json: {uid: "earlier", token: "islamdb1.earlier"}});
  });
  await page.goto("/about");
  await expect(page.getByRole("button", {name: "Profile menu"})).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("islamdb-session")!))).toEqual(session);
});
