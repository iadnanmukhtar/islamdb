import { expect, test } from "@playwright/test";
import { mockGoogle } from "./mock-google";

test.use({ serviceWorkers: "block" });

test("add, switch across tabs, sign out individually and revoke all saved sessions", async ({ page, context }, info) => {
  await mockGoogle(page);
  const users = [
    { uid: "a", name: "Amina Khan", email: "amina@example.com" },
    { uid: "b", name: "Omar Ali", email: "omar@example.com" },
  ];
  const revoked: string[] = [];
  const popups: string[] = [];
  page.on("popup", popup => popups.push(popup.url()));
  const profile = page.getByRole("button", { name: "Profile menu" });
  const menu = page.locator(".avatar-menu-list");
  const path = "/about?lang=en#library";
  await context.route("**/api/v1/login/session", route => {
    const user = users.find(u => "Bearer islamdb1." + u.uid === route.request().headers().authorization);
    return route.fulfill({ json: { user: user || null } });
  });
  await context.route("**/api/v1/login/logout", route => {
    revoked.push(route.request().headers().authorization);
    return route.fulfill({ json: { status: 200 } });
  });
  await page.route("**/api/v1/login/google", route => route.fulfill({
    json: { user: users[1], userId: "b", token: "islamdb1.b" },
  }));
  await page.goto(path);
  await page.evaluate(() => localStorage.setItem("islamdb-session", JSON.stringify({ uid: "a", token: "islamdb1.a", admin: false })));
  await page.reload();
  const second = await context.newPage();
  await second.goto(path);
  await expect(second.locator(".avatar-menu-identity")).toContainText("Amina");
  async function add() {
    await expect(menu.getByText("Add another account")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const button = menu.getByRole("button", { name: "Continue with Google" });
    await expect(button).toBeVisible();
    expect(await page.evaluate(() => {
      const options = Reflect.get(window, "googleConfig");
      return [options.use_fedcm_for_button, options.auto_select, !!options.button_auto_select];
    })).toEqual([true, false, false]);
    await button.click();
    await expect(page.locator(".avatar-menu-identity")).toContainText("Omar");
    await profile.click();
  }
  await profile.click();
  await add();
  await expect(second.locator(".avatar-menu-identity")).toContainText("Omar");
  await expect(menu.getByText("amina@example.com")).toBeVisible();
  await expect(page).toHaveURL(path);
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(menu).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath("menu-" + width + ".png") });
  }
  await menu.getByText("Amina Khan").click();
  await expect(page.locator(".avatar-menu-identity")).toContainText("Amina");
  await profile.click();
  await menu.getByText("Omar Ali").click();
  await expect(page.locator(".avatar-menu-identity")).toContainText("Omar");
  await profile.click();
  await menu.getByText("Sign out", { exact: true }).click();
  await expect(page.locator(".avatar-menu-identity")).toContainText("Amina");
  expect(revoked).toEqual(["Bearer islamdb1.b"]);
  expect(popups).toEqual([]);
  await profile.click();
  await expect(menu.getByText("Omar Ali")).toHaveCount(0);
  await add();
  await menu.getByText("Sign out of all accounts").click();
  await expect(page).toHaveURL(url => url.pathname === "/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  expect(revoked).toEqual(["Bearer islamdb1.b", "Bearer islamdb1.a", "Bearer islamdb1.b"]);
  expect(await page.evaluate(() => localStorage.getItem("islamdb-session"))).toBe("null");
});

test("an expired saved session prompts for Google without replacing the active reader", async ({ page }) => {
  await mockGoogle(page);
  const user = { uid: "a", name: "Current Reader", email: "current@example.com" };
  const active = { uid: user.uid, token: "islamdb1.active", admin: false };
  await page.addInitScript(session => localStorage.setItem("islamdb-session", JSON.stringify(session)), {
    ...active, others: [{ uid: "b", token: "islamdb1.old", name: "Expired Reader", email: "old@example.com" }],
  });
  await page.route("**/api/v1/login/session", route => route.fulfill({
    json: { user: route.request().headers().authorization === "Bearer " + active.token ? user : null },
  }));
  await page.goto("/about");
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByText("Expired Reader").click();
  await expect(page.locator(".avatar-menu-add")).toContainText("This session expired");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("islamdb-session")!))).toEqual(active);
  await expect(page.locator(".avatar-menu-identity")).toContainText("Current Reader");
});

test("adding the same Google identity refreshes its session without creating a duplicate", async ({ page }) => {
  await mockGoogle(page);
  const user = { uid: "same", name: "Test Reader" };
  await page.addInitScript(() => localStorage.setItem("islamdb-session", JSON.stringify({ uid: "same", token: "old" })));
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user } }));
  await page.route("**/api/v1/login/google", route => route.fulfill({ json: { user, userId: user.uid, token: "new" } }));
  await page.goto("/about");
  const profile = page.getByRole("button", { name: "Profile menu" });
  await profile.click();
  await page.locator(".avatar-menu-add").getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("islamdb-session")!).token)).toBe("new");
  await expect(page.locator(".avatar-menu-account")).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("islamdb-session")!))).toEqual({
    uid: user.uid, token: "new", admin: false,
  });
});

test("an expired active session falls back to the remaining account with fresh permissions", async ({ page }) => {
  await mockGoogle(page);
  await page.addInitScript(() => {
    if (localStorage.getItem("islamdb-session") !== null) return;
    localStorage.setItem("hadithdb_edit_mode", "1");
    localStorage.setItem("islamdb-session", JSON.stringify({
      uid: "old", token: "islamdb1.old", admin: true,
      others: [{ uid: "next", token: "islamdb1.next", name: "Next Reader", email: "next@example.com" }],
    }));
  });
  await page.route("**/api/v1/login/session", route => route.fulfill({
    json: { user: route.request().headers().authorization === "Bearer islamdb1.next"
      ? { uid: "next", name: "Next Reader" } : null },
  }));
  await page.goto("/about", { waitUntil: "commit" });
  await expect(page.locator(".avatar-menu-identity")).toContainText("Next Reader");
  expect(await page.evaluate(() => localStorage.getItem("hadithdb_edit_mode"))).toBeNull();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("islamdb-session")!))).toEqual({
    uid: "next", token: "islamdb1.next", admin: false,
  });
});

test("Google can be retried inside the profile menu after a script failure", async ({ page }) => {
  await mockGoogle(page);
  await page.addInitScript(() => localStorage.setItem("islamdb-session", JSON.stringify({ uid: "a", token: "fixture" })));
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { uid: "a", name: "Reader" } } }));
  await page.route("https://accounts.google.com/gsi/client", route => route.abort(), { times: 1 });
  await page.goto("/about");
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("button", { name: "Retry Google sign-in" }).click();
  await expect(page.locator(".avatar-menu-add").getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("one click switches a saved account even when Google cannot load", async ({ page, context }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    if (localStorage.getItem("islamdb-session")) return;
    localStorage.setItem("islamdb-session", JSON.stringify({
      uid: "one", token: "islamdb1.one", admin: false,
      others: [{ uid: "two", token: "islamdb1.two", name: "Second Reader", email: "two@example.com" }],
    }));
  });
  await page.route("https://accounts.google.com/**", route => route.abort());
  await page.route("**/api/v1/login/session", route => {
    const second = route.request().headers().authorization === "Bearer islamdb1.two";
    return route.fulfill({ json: { user: second ? {uid: "two", name: "Second Reader"} : {uid: "one", name: "First Reader"} } });
  });
  const path = "/quran:2:255";
  await page.goto(path);
  await expect(page.locator(".quran-study-hero")).toBeInViewport();
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("button", { name: /Second Reader/ }).click();
  await expect(page.locator(".avatar-menu-identity")).toContainText("Second Reader");
  await expect(page.locator(".google-sign-in-dialog")).toHaveCount(0);
  await expect(page).toHaveURL(path);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
  expect(await page.evaluate(() => history.state?.accountStudyY)).toBeUndefined();
  expect(context.pages()).toHaveLength(1);
});
