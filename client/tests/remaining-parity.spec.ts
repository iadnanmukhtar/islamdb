import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "unlocked-sunnah-day",
      String(Math.floor((Date.now() - 5 * 36e5) / 864e5)),
    ),
  );
});
test("translation range preserves three distinct ayat and opens word study", async ({
  page,
}) => {
  await page.goto("/quran/en-khattab/quran:2:1-3");
  const rows = page.locator(".reading");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText("Book");
  await rows.nth(1).getByText("Word study", { exact: true }).click();
  await expect(rows.nth(1).locator("details[open]")).toContainText(/book/i);
  const select = page.getByLabel("Switch translation");
  const alias = await select
    .locator("option")
    .evaluateAll((opts) =>
      opts
        .map((o) => (o as HTMLOptionElement).value)
        .find((v) => v !== "en-khattab")!,
    );
  await select.selectOption(alias);
  await expect(page).toHaveURL(new RegExp(alias + "/quran:2:1-3$"));
  await expect(rows).toHaveCount(3);
});
test("Sharh switches authors on the same hadith", async ({ page }) => {
  await page.goto("/sharh/bukhari-ibnhajar/bukhari:1");
  await page.locator("summary[aria-label='Primary hadith']").click();
  await expect(page.locator("details.parallel")).toContainText("intentions");
  await page
    .getByLabel("Commentary", { exact: true })
    .selectOption("/sharh/bukhari-ayni/bukhari:1");
  await expect(page).toHaveURL(/bukhari-ayni\/bukhari:1$/);
});
test("print two sections produces only their numbered reports", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.print = () => {};
  });
  await page.goto("/bukhari/1/1");
  await page.getByRole("button", { name: "Print book" }).click();
  const dialog = page.getByRole("dialog", { name: "Print book" });
  await dialog.getByLabel("End", { exact: true }).selectOption("1");
  await dialog.getByRole("button", { name: "Print range" }).click();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".book-printout h3")).toHaveText([
    "bukhari:1",
    "bukhari:2",
  ]);
  await expect(page.locator(".book-printout")).toBeVisible();
  await expect(page.locator(".chapter-stream")).toBeHidden();
  const pdf = await page.pdf();
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
});
async function openClientRoute(
  page: import("@playwright/test").Page,
  path: string,
) {
  await page.goto("/");
  await page.waitForFunction(() => !!document.querySelector(".home-library"));
  await page.evaluate((path) => {
    const link = document.createElement("a");
    link.href = path;
    link.textContent = "Open fixture";
    document.body.append(link);
    link.click();
    link.remove();
  }, path);
}
test("billing saves auto-recharge independently of checkout", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  const config = {
    enabled: true,
    currency: "usd",
    packages: [{ id: "starter", label: "Starter", points: 1000, amount: 1000 }],
    autoRechargeDefaults: { packageId: "starter", thresholdPoints: 10 },
  };
  let saved: unknown;
  await page.route("**/api/v1/payments/**", async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split("/").pop();
    if (endpoint === "config") return route.fulfill({ json: config });
    if (endpoint === "summary")
      return route.fulfill({
        json: {
          config,
          balance: 100,
          ledger: [],
          profile: { autoRechargeEnabled: true },
        },
      });
    expect(endpoint).toBe("auto-recharge");
    saved = route.request().postDataJSON();
    return route.fulfill({ json: { requiresCheckout: false } });
  });
  await openClientRoute(page, "/settings");
  await page.getByText("Points & billing", { exact: true }).click();
  await page.getByLabel("Threshold").fill("30");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Auto-recharge settings saved.")).toBeVisible();
  expect(saved).toEqual({
    enabled: true,
    thresholdPoints: 30,
    packageId: "starter",
  });
});
test("signed moderator approves the reviewed version and refreshes the queue", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "moderator", token: "fixture" }),
    ),
  );
  let approved = false;
  await page.route("**/api/v1/pages/community/moderation", (route) =>
    route.fulfill({
      json: {
        pending: approved
          ? []
          : [
              {
                id: 66,
                title: "Reviewed draft",
                url: "/community/p/fixture",
                version: 8,
              },
            ],
        reports: [],
      },
    }),
  );
  await page.route("**/api/v1/community/posts/66/moderation", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      action: "approve",
      version: 8,
    });
    approved = true;
    return route.fulfill({ json: { saved: true } });
  });
  await openClientRoute(page, "/community/moderation");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(page.getByText("Reviewed draft")).toHaveCount(0);
});
test("mobile API serves timed audio and requires identity for scheduled review", async ({
  request,
}) => {
  const audio = await request.get(
    "/quran/api/proxy/quran-audio/passage?s=2&from=255",
  );
  expect((await audio.json()).audio[0].verseKey).toBe("2:255");
  expect(
    (
      await request.get("/quran/api/memorization/review/sessions/active")
    ).status(),
  ).toBe(401);
});
test("first publication displays pending moderation and retains the draft", async ({
  page,
}) => {
  await page.route("**/api/v1/community/posts", async (route) => {
    expect(route.request().postDataJSON().action).toBe("publish");
    await route.fulfill({
      json: {
        post: {
          id: 667,
          status: "pending",
          version: 2,
          url: "/community/p/fixture",
        },
      },
    });
  });
  await page.goto("/community/write");
  await page.getByLabel("Title", { exact: true }).fill("Fixture");
  await page.getByLabel("Markdown").fill("Article text");
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Submitted for moderation.",
  );
  await expect(page).toHaveURL(/community\/write$/);
});

test("translation estimate precedes generation and renders the returned balance", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  const steps: string[] = [];
  await page.route(/\/api\/v1\/content-translations(?:[/?]|$)/, async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.pathname.endsWith("/languages"))
      return route.fulfill({
        json: {
          enabled: true,
          features: { tafsir: true },
          languages: [{ code: "en", label: "English" }],
        },
      });
    if (url.pathname.endsWith("/estimate")) {
      steps.push("estimate");
      expect(url.searchParams.get("itemType")).toBe("hadith");
      return route.fulfill({ json: { points: 3, balance: 10, wordCount: 25 } });
    }
    steps.push("translate");
    expect(req.postDataJSON()).toMatchObject({
      itemType: "hadith",
      targetLanguage: "en",
    });
    return route.fulfill({
      json: {
        content: { body: "Translated fixture text" },
        balance: 7,
        points: 3,
      },
    });
  });
  await openClientRoute(page, "/bukhari:1");
  await page.getByText("Translate this hadith", { exact: true }).click();
  await page.getByRole("button", { name: "Estimate translation" }).click();
  await expect(page.getByText("3 points · 25 words")).toBeVisible();
  await page.getByRole("button", { name: "Translate", exact: true }).click();
  await expect(page.getByText("Translated fixture text")).toBeVisible();
  await expect(page.getByText("Balance · 7 points")).toBeVisible();
  expect(steps).toEqual(["estimate", "translate"]);
});
test("editorial passage keeps the chosen translation on navigation", async ({
  page,
}) => {
  await page.goto("/quran/en-khattab/2/1");
  await expect(page.locator(".reading")).toHaveCount(7);
  await expect(page.locator(".reading").nth(1)).toContainText("Book");
  await page
    .locator(".reading")
    .nth(1)
    .getByRole("button", { name: "Study ayah 2:2" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Study Quran 2:2" });
  await dialog.getByRole("button", { name: "Tafsir" }).click();
  await expect(
    dialog.getByRole("link", { name: "Open full page" }),
  ).toHaveAttribute("href", "/quran/tafsir/jalalayn/quran:2:2");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByLabel("Switch translation")).toHaveValue("en-khattab");
});
