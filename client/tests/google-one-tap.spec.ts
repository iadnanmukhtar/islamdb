import { expect, test, type Page } from "@playwright/test";

async function mockGoogle(page: Page) {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.route("https://accounts.google.com/gsi/client", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.google = { accounts: { id: {
      initialize(options) { window.signIn = options.callback; console.count("initialize"); },
      prompt() { console.count("prompt"); },
      cancel() { console.count("cancel"); },
      renderButton(host) {
        const button = document.createElement("button");
        button.textContent = "Continue with Google";
        button.onclick = () => window.signIn({credential: "test-credential"});
        host.append(button);
      },
      disableAutoSelect() { sessionStorage.setItem("disabled-auto-select", "yes"); }
    } } };`,
  }));
}

test("guest header and One Tap follow the current route at phone and desktop widths", async ({ page }) => {
  await mockGoogle(page);
  const calls: string[] = [];
  page.on("console", msg => calls.push(msg.text()));
  for (const [path, width] of [["/", 1440], ["/quran", 390], ["/about", 1440]] as const) {
    await page.setViewportSize({ width, height: 840 });
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
    expect(calls.filter(call => call.startsWith("prompt:"))).toHaveLength(0);
  }
  await page.goto("/books");
  await expect.poll(() => calls.filter(call => call.startsWith("prompt:")).length).toBe(1);
  await page.locator('.site-primary-nav a[href="/quran"]').click();
  await expect(page).toHaveURL(/\/quran$/);
  await expect.poll(() => calls.filter(call => call.startsWith("cancel:")).length).toBe(1);
});

test("Google credentials establish a session and sign-out restores the guest header", async ({ page }) => {
  await mockGoogle(page);
  const user = { uid: "test-user", name: "Test Reader", photo: "/static/img/logo2.svg" };
  await page.route("**/api/v1/login/google", async route => {
    const { credential, g_csrf_token } = route.request().postDataJSON();
    expect(credential).toBe("test-credential");
    expect(await route.request().headerValue("cookie")).toContain("g_csrf_token=" + g_csrf_token);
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
  const calls: string[] = [];
  page.on("console", msg => calls.push(msg.text()));
  await page.setViewportSize({ width: 390, height: 844 });
  const path = "/quran?lang=en#library";
  await page.goto(path);
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  const accountDialog = page.getByRole("dialog", { name: "Sign in with Google" });
  await expect(accountDialog).toBeVisible();
  expect(calls.filter(call => call.startsWith("prompt:"))).toHaveLength(0);
  await accountDialog.getByRole("button", {name: "Close"}).click();
  await page.getByRole("button", {name: "Open menu"}).click();
  await page.locator("#offcanvas-topnav").getByRole("button", {name: "Sign in with Google"}).click();
  await expect(accountDialog).toBeVisible();
  const position = await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = "auto";
    window.scrollTo(0, 220);
    return { y: window.scrollY, documentStart: performance.timeOrigin };
  });
  expect(position.y).toBeGreaterThan(0);
  const url = page.url();
  await accountDialog.getByRole("button", {name: "Continue with Google"}).click();
  await expect(accountDialog).toHaveCount(0);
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
  await expect(landing.getByRole("heading", { name: "How Quran memorization works" })).toBeVisible();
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
