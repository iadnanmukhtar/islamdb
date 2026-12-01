import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test("Manage notification categories and author emails at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "reader", token: "fixture" }));
    });
    let preferences = { enabled: true, likes: false, reflections: true, replies: true, reactions: true, articles: true };
    let email = true;
    await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { uid: "reader" } } }));
    await page.route("**/api/v1/community/me", route => route.fulfill({
      json: { subscriptions: [{ name: "Writer", handle: "writer", email }] },
    }));
    await page.route("**/api/v1/community/email-preferences", route => {
      if (route.request().method() === "PUT") preferences = route.request().postDataJSON().preferences;
      return route.fulfill({ json: { preferences } });
    });
    await page.route("**/api/v1/community/authors/writer/follow", route => {
      expect(route.request().postDataJSON()).toEqual({ following: true, email: !email });
      email = !email;
      return route.fulfill({ json: { email } });
    });
    await page.goto("/community/email-preferences");
    const likes = page.getByRole("switch", { name: "Likes", exact: true });
    await likes.check();
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByText("Email preferences saved.")).toBeVisible();
    await page.getByRole("button", { name: "Unsubscribe from all emails" }).click();
    await expect(likes).toBeDisabled();
    await expect(likes).toBeChecked();
    await page.getByRole("button", { name: "Unsubscribe from Writer" }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: "Subscribe to Writer" })).toBeVisible();
    await expect(likes).toBeDisabled();
    await page.getByRole("switch", { name: "Receive email notifications" }).check();
    await expect(likes).toBeEnabled();
    await page.getByRole("button", { name: "Subscribe to Writer" }).click();
    await expect(page.getByRole("button", { name: "Unsubscribe from Writer" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("Email links show a confirmation and reject malformed tokens", async ({ page, request }) => {
  const response = await page.goto("/community/unsubscribe/" + "a".repeat(64));
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  await expect(page.getByRole("button", { name: "Unsubscribe from emails" })).toBeVisible();
  const path = "/community/email-unsubscribe/invalid/likes";
  expect((await page.goto(path))?.status()).toBe(400);
  await expect(page.getByText("Invalid unsubscribe link.")).toBeVisible();
  expect((await request.post(path, { form: { "List-Unsubscribe": "One-Click" } })).status()).toBe(400);
});
