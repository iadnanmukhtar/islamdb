import { expect, test } from "@playwright/test";
import { mockGoogle } from "./mock-google";

test.use({serviceWorkers: "block"});

test("guest header and One Tap follow the current route at phone and desktop widths", async ({ page }) => {
  await mockGoogle(page);
  const calls: string[] = [];
  page.on("console", msg => calls.push(msg.text()));
  await page.goto("/about");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  expect(calls.filter(call => call.startsWith("prompt:"))).toHaveLength(0);
  await page.goto("/quran");
  await expect.poll(() => calls.filter(call => call.startsWith("prompt:")).length).toBe(1);
  await page.locator('a[href="/about"]').last().click();
  await expect(page).toHaveURL(/\/about$/);
  await expect.poll(() => calls.filter(call => call.startsWith("cancel:")).length).toBe(1);
});

test.describe("avatar touch target", () => {
  test.use({ hasTouch: true });
  test("the full avatar button accepts taps without covering search", async ({page}) => {
    await mockGoogle(page);
    // Exercise the outer-edge fallback before the Google button is available.
    await page.route("https://accounts.google.com/gsi/client", route => route.abort(), {times: 1});
    const user = {uid: "avatar-touch", name: "Test Reader", photo: "/static/img/logo2.svg"};
    await page.route("**/api/v1/login/google", route => route.fulfill({json: {user, userId: user.uid, token: "fixture"}}));
    await page.goto("/books");
    await page.waitForFunction(() => !document.querySelector('script[src="https://accounts.google.com/gsi/client"]') && performance.getEntriesByType("resource").some(entry => entry.name.includes("accounts.google.com/gsi/client")));
    const avatar = page.locator(".guest-avatar, button[aria-label='Profile menu']");
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({width, height: 844});
      await expect(avatar).toBeVisible();
      const hits = await avatar.evaluate(button => {
        const {x, y, width, height} = button.getBoundingClientRect();
        const points = [1, 6, 22, 37, 43];
        return { width, height, allInside: points.every(dx => points.every(dy =>
          button.contains(document.elementFromPoint(x + dx, y + dy)))) };
      });
      expect(hits).toEqual({width: 44, height: 44, allInside: true});
      const search = page.getByRole("button", {name: "Search the library"});
      expect(await search.evaluate(button => {
        const rect = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(rect.right - 2, rect.top + rect.height / 2));
      })).toBe(true);
    }
    await page.setViewportSize({width: 390, height: 844});
    await avatar.tap({position: {x: 1, y: 1}});
    await page.getByRole("dialog").getByRole("button", {name: "Continue with Google"}).click();
    await expect(avatar).toHaveAttribute("aria-label", "Profile menu");
    await avatar.tap({position: {x: 43, y: 43}});
    await expect(avatar).toHaveAttribute("aria-expanded", "true");
  });
});

test("Google credentials establish a session and sign-out restores the guest header", async ({ page, browserName }) => {
  await mockGoogle(page, "unavailable");
  const user = { uid: "test-user", name: "Test Reader", photo: "/static/img/logo2.svg" };
  await page.route("**/api/v1/login/google", async route => {
    const { credential, g_csrf_token } = route.request().postDataJSON();
    expect(credential).toBe("test-credential");
    const header = await route.request().headerValue("cookie");
    if (browserName === "webkit" && header === null) {
      // WebKit may add cookies after Playwright intercepts the request.
      const cookies = await page.context().cookies(route.request().url());
      expect(cookies.find(cookie => cookie.name === "g_csrf_token")?.value).toBe(g_csrf_token);
    } else expect(header).toContain("g_csrf_token=" + g_csrf_token);
    await route.fulfill({ json: { user, userId: user.uid, token: "hdb1.fixture" } });
  });
  await page.route("**/api/v1/login/persistent", async route => {
    expect(await route.request().headerValue("authorization")).toBe("Bearer hdb1.fixture");
    await route.fulfill({ json: { token: "islamdb1.fixture" } });
  });
  await page.context().route("**/api/v1/login/session", async route => {
    expect(await route.request().headerValue("authorization")).toBe("Bearer islamdb1.fixture");
    await route.fulfill({ json: { user } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const path = "/quran?lang=en#library";
  await page.goto(path);
  const accountDialog = page.getByRole("dialog", { name: "Sign in with Google" });
  await page.getByRole("button", {name: "Open menu"}).click();
  await page.locator("#offcanvas-topnav").getByRole("button", {name: "Sign in with Google"}).click();
  await expect(accountDialog).toBeVisible();
  const shelf = page.locator(".library-shelf");
  await expect(shelf).toBeVisible();
  // Hold the member edition refresh open to catch a page-wide loading fallback.
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/v1/library/quran", async route => {
    if (await route.request().headerValue("authorization")) await hold;
    await route.continue();
  });
  const memberRequest = page.waitForRequest(async request =>
    request.url().endsWith("/api/v1/library/quran") && !!(await request.headerValue("authorization")));
  const position = await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = "auto";
    window.scrollTo(0, 220);
    return { y: window.scrollY, documentStart: performance.timeOrigin };
  });
  expect(position.y).toBeGreaterThan(0);
  const url = page.url();
  await accountDialog.getByRole("button", {name: "Continue with Google"}).click();
  await expect(accountDialog).toHaveCount(0);
  const refresh = await memberRequest;
  try {
    await expect(shelf).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(position.y);
  } finally {
    release();
  }
  await (await refresh.response())?.finished();
  await expect(page).toHaveURL(url);
  expect(await page.evaluate(() => ({ y: window.scrollY, documentStart: performance.timeOrigin }))).toEqual(position);
  await expect(page.getByRole("button", { name: "Profile menu" })).toBeVisible();
  const photo = page.locator(".site-account-trigger .account-avatar");
  await expect(photo).toHaveAttribute("src", user.photo);
  await expect.poll(() => photo.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(photo).toBeVisible();
  const otherTab = await page.context().newPage();
  await mockGoogle(otherTab);
  await otherTab.goto("/about");
  await expect(otherTab.getByRole("button", { name: "Profile menu" })).toBeVisible();
  await page.route("**/api/v1/login/logout", async route => {
    expect(await route.request().headerValue("authorization")).toBe("Bearer islamdb1.fixture");
    await route.fulfill({ json: { status: 200 } });
  });
  await page.goto("/books");
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(url => url.pathname === "/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await expect(otherTab.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("islamdb-session")!))).toBeNull();
});

for (const width of [390, 1440]) {
  test(`automatic One Tap signs in on the home page at ${width}px`, async ({ page }) => {
    await mockGoogle(page);
    const user = { uid: "google-button", name: "Test Reader" };
    await page.route("**/api/v1/login/google", route => route.fulfill({ json: { user, userId: user.uid, token: "fixture" } }));
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    const url = page.url();
    await expect.poll(() => page.evaluate(() => Reflect.get(window, "oneTapReady"))).toBe(true);
    await page.evaluate(() => Reflect.get(window, "signIn")({credential: "one-tap-fixture"}));
    await expect(page.getByRole("button", {name: "Profile menu"})).toBeVisible();
    await expect(page).toHaveURL(url);
  });
}

test("old account URLs lead home without showing an account page", async ({page}) => {
  await mockGoogle(page);
  for (const path of ["/account", "/sign-in", "/sign-out"]) {
    await page.goto(path);
    await expect(page).toHaveURL(url => url.pathname === "/");
    await expect(page.getByRole("heading", {name:"Account", exact:true})).toHaveCount(0);
  }
});

test("Mudhakkir landing presents the guide and opens progress after sign-in", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.route("**/api/v1/account/config", route => route.fulfill({ json: { googleClientId: "fixture" } }));
  await page.route("https://accounts.google.com/gsi/client", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.google = { accounts: { id: {
      initialize(options) { this.complete = options.callback; },
      renderButton(host) { const button = document.createElement("button");
        button.textContent = "Sign in with Google";
        button.onclick = () => this.complete({credential: "fixture"});
        host.append(button); },
      prompt() {}, cancel() {}
    } } };`,
  }));
  const user = { uid: "landing-fixture", name: "Test Reader" };
  await page.route("**/api/v1/login/google", route => route.fulfill({ json: { user, userId: user.uid, token: "fixture" } }));
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user } }));
  await page.route("**/api/v1/memorization/**", route => route.fulfill({ json: { sessions: [], groups: [], stats: {} } }));
  await page.goto("/mudhakkir");
  await expect(page).toHaveURL(/\/quran\/review$/);
  const landing = page.locator(".quran-memorization-welcome");
  await expect(landing.getByRole("region", { name: "How Quran memorization works" })).toBeVisible();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const cards = landing.locator(".quran-memorization-welcome-feature");
    const first = (await cards.nth(0).boundingBox())!;
    const second = (await cards.nth(1).boundingBox())!;
    expect(first.width).toBeGreaterThan(200);
    if (width === 390) expect(second.y).toBeGreaterThan(first.y + first.height);
    else expect(second.y).toBe(first.y);
    const gallery = landing.getByRole("list", { name: "Quran memorization screen previews" });
    expect(await gallery.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(width === 390);
  }
  await landing.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page.getByRole("heading", { name: "Memorization progress" })).toBeVisible();
  await expect(landing).toHaveCount(0);
});

test("unavailable One Tap falls back to a compact centered dialog", async ({ page }) => {
  await mockGoogle(page, "unavailable");
  await page.goto("/about");
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await page.locator(".guest-avatar").click();
    const dialog = page.getByRole("dialog", { name: "Sign in with Google" });
    await expect(dialog.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(320);
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(1);
    expect(Math.abs(box.y + box.height / 2 - 360)).toBeLessThan(1);
    expect(await dialog.evaluate(el => el.matches(":modal"))).toBe(true);
    expect(await page.evaluate(() => "oneTapReady" in window)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});

test("manual One Tap completes in place without an intermediate dialog or window", async ({ page, context }) => {
  await mockGoogle(page);
  const user = { uid: "one-tap", name: "Reader" };
  await page.route("**/api/v1/login/google", route => route.fulfill({ json: { user, userId: user.uid, token: "fixture" } }));
  await page.goto("/about");
  const start = await page.evaluate(() => performance.timeOrigin);
  await page.locator(".guest-avatar").click();
  await page.waitForFunction(() => "oneTapReady" in window);
  await expect(page.locator(".google-sign-in-dialog")).toHaveCount(0);
  await page.evaluate(() => Reflect.get(window, "signIn")({ credential: "test-credential" }));
  await expect(page.getByRole("button", { name: "Profile menu" })).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(start);
  expect(context.pages()).toHaveLength(1);
});

test("an explicit sign-in reuses an active One Tap prompt and respects cancellation", async ({ page }) => {
  await mockGoogle(page);
  const prompts: string[] = [];
  page.on("console", msg => { if (msg.text().startsWith("prompt:")) prompts.push(msg.text()); });
  await page.goto("/quran");
  await page.waitForFunction(() => "oneTapReady" in window);
  await page.locator(".guest-avatar").click();
  await page.evaluate(() => Reflect.get(window, "notifyGoogle")({
    isSkippedMoment: () => true, getSkippedReason: () => "user_cancel",
  }));
  await expect(page.locator(".google-sign-in-dialog")).toHaveCount(0);
  expect(prompts).toHaveLength(1);
  await page.locator(".guest-avatar").click();
  await expect(page.locator(".google-sign-in-dialog")).toBeVisible();
});

test("a credential issuance failure offers the existing fallback", async ({ page }) => {
  await mockGoogle(page);
  await page.goto("/about");
  await page.locator(".guest-avatar").click();
  await page.waitForFunction(() => "oneTapReady" in window);
  await page.evaluate(() => Reflect.get(window, "notifyGoogle")({
    isSkippedMoment: () => true, getSkippedReason: () => "issuing_failed",
  }));
  await expect(page.getByRole("dialog").getByRole("button", { name: "Continue with Google" })).toBeVisible();
});
