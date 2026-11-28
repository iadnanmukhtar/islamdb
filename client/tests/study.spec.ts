import { test, expect } from "@playwright/test";
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() =>
    localStorage.setItem(
      "unlocked-sunnah-day",
      String(Math.floor((Date.now() - 5 * 36e5) / 864e5)),
    ),
  );
});
test("Arabic reader, comparison, keyboard turns and offline reload", async ({
  page,
  context,
}) => {
  await page.goto("/quran:2:255");
  await expect(page.locator("h1")).toHaveText("Quran 2:255");
  await expect(page.locator(".reading .arabic")).toContainText("ٱللَّهُ");
  await page.getByRole("link", { name: "Compare translations" }).click();
  await expect(page.locator(".parallel")).toContainText("Primary text");
  await page.goto("/quran:2:255");
  await page.getByRole("button", { name: "Vowel marks" }).click();
  await expect(
    page.getByRole("button", { name: "Vowel marks" }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/2:256$/);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBeTruthy();
  await page.waitForFunction(async () => {
    const d = await indexedDB.databases();
    return d.some((x) => x.name === "islamdb-study");
  });
  await expect(page.locator(".reading .arabic")).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("h1")).toHaveText("Quran 2:256");
  await expect(page.locator(".reading .arabic")).toBeVisible();
});
test("search from the library on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Search the library", exact: true })
    .click();
  await page.getByRole("dialog").getByRole("textbox").fill("mercy");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("Search results for mercy");
  await expect(page.locator("article a").first()).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
test("local notebook citation, links and persisted draft", async ({ page }) => {
  await page.goto("/notebook?cite=/quran:2:255");
  await expect(page.locator("blockquote")).toContainText("quran:2:255");
  await page.getByLabel("Title", { exact: true }).fill("Intentions");
  await page.getByLabel("Markdown").fill("See [[Mercy]].");
  await page.getByRole("button", { name: "Save note" }).click();
  await page.getByRole("link", { name: "Mercy", exact: true }).click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Mercy");
  await expect(page.getByRole("heading", { name: "Backlinks" })).toBeVisible();
  await page.reload();
  await page
    .locator("aside")
    .getByRole("button", { name: "Intentions" })
    .click();
  await expect(page.getByLabel("Markdown")).toHaveValue("See [[Mercy]].");
});
test("scheduled review uses the server attempt token and records mistakes", async ({
  page,
  context,
}) => {
  await context.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  let grade: any;
  await context.route("**/api/v1/memorization/**", async (route) => {
    const url = route.request().url();
    let data: any = {};
    if (url.endsWith("/active")) data = { session: { session_id: "session" } };
    else if (url.endsWith("/next"))
      data = grade
        ? { complete: true }
        : {
            ayah: {
              surah_number: 2,
              ayah_number: 255,
              attempt_token: "issued-token",
            },
          };
    else if (url.endsWith("/reviews")) grade = route.request().postDataJSON();
    else throw Error(url);
    await route.fulfill({ json: data });
  });
  await page.goto("/quran/review");
  await expect(page.getByRole("link", { name: "Quran 2:255" })).toBeVisible();
  await page.getByRole("button", { name: "Reveal word", exact: true }).click();
  await page.getByRole("button", { name: "Mistakes · 0" }).click();
  await page.getByRole("button", { name: "good", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Review complete.");
  expect(grade).toMatchObject({
    grade: "good",
    mistake_count: 1,
    session_id: "session",
    attempt_token: "issued-token",
  });
});
test("public Community and article SSR", async ({ request }) => {
  const feed = await request.get("/community");
  expect(feed.ok()).toBeTruthy();
  expect(await feed.text()).toContain("<article");
  const book = await request.get("/bukhari:1");
  expect(await book.text()).toContain("intentions");
  const blog = await request.get("/blog/Iddah%20and%20Mourning");
  expect(blog.status()).toBe(200);
  expect(await blog.text()).toContain("Mourning");
});
test("draft article editor preserves the returned identity and embeds a real citation", async ({
  page,
  context,
}) => {
  let saved: any;
  const calls: string[] = [];
  await context.route("**/api/v1/community/posts**", async (route) => {
    const req = route.request();
    expect(["PUT", "POST"]).toContain(req.method());
    calls.push(req.method());
    saved = { ...req.postDataJSON(), id: 42, version: calls.length };
    await route.fulfill({ json: { post: saved } });
  });
  await page.goto("/community/write");
  await page.getByLabel("Title", { exact: true }).fill("Review draft");
  await page.getByLabel("Citation", { exact: true }).fill("bukhari:1");
  await page.getByRole("button", { name: "Insert passage" }).click();
  await expect(page.getByLabel("Markdown")).toHaveValue(/intentions/);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status")).toHaveText("Draft saved.");
  await page.getByLabel("Title", { exact: true }).fill("Updated draft");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls).toEqual(["POST", "PUT"]);
  expect(saved.title).toBe("Updated draft");
});
test("notebook retains both local and server versions on conflict", async ({
  page,
  context,
}) => {
  await context.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  let original = "";
  const stored: any[] = [];
  await context.route("**/api/v1/study/notes**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (req.method() === "PUT") {
      const note = req.postDataJSON();
      if (!original) original = note.source_key;
      if (note.source_key === original)
        return route.fulfill({
          status: 409,
          json: { error: "Changed elsewhere" },
        });
      stored.push(note);
      return route.fulfill({ json: { note: { ...note, version: 1 } } });
    }
    if (url.searchParams.has("source"))
      return route.fulfill({
        json: {
          note: {
            source_key: original,
            title: "Server copy",
            markdown: "Other edits",
            version: 2,
          },
        },
      });
    await route.fulfill({ json: { notes: [], hasMore: false } });
  });
  await page.goto("/notebook");
  await page.getByRole("button", { name: /New note/ }).click();
  await page.getByLabel("Title", { exact: true }).fill("Local");
  await page.getByLabel("Markdown").fill("Local edits");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("alert")).toContainText("changed elsewhere");
  await page.getByRole("button", { name: "Keep both versions" }).click();
  await expect(page.locator("aside")).toContainText("Server copy");
  await expect.poll(() => stored.length).toBeGreaterThan(0);
  expect(stored[0].markdown).toBe("Local edits");
});

test("Unlocked libraries retain their shelves, branding and navigation", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".unlocked-brand")).toHaveText("Ḥadīth Unlocked");
  await expect(page.locator(".library-deck-controls")).toContainText("1 / 8");
  await page.getByRole("button", { name: "Next book" }).click();
  await expect(page.locator(".library-deck-controls")).toContainText("2 / 8");
  await page.getByLabel("Search books").fill("bukhari");
  await expect(page.locator('.library-volume[href="/bukhari"]')).toBeVisible();
  await expect(page.locator('.library-volume[href="/muslim"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Sunnah of the Day" }).click();
  await expect(page.getByRole("dialog")).toContainText("Sunnah of the Day");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.goto("/quran");
  await expect(page.locator(".unlocked-brand")).toHaveText("Quran Unlocked");
  await expect(page.locator(".library-deck-controls")).toContainText("1 / 11");
  await page.getByRole("button", { name: "Navigate Quran" }).click();
  await page.getByRole("searchbox", { name: "Search Surah" }).fill("baqarah");
  await expect(
    page.getByRole("dialog").getByRole("link", { name: /al-Baqarah/ }),
  ).toHaveAttribute("href", /navigate\?ref=2%3A1&mode=study&destination=passage$/);
});

test("Bukhari contents, expansion, canonical chapter and scrolling in both directions", async ({
  page,
}) => {
  await page.goto("/bukhari");
  const toc = page.locator(".hu-toc");
  await expect(toc.locator("tr")).toHaveCount(97);
  const toggle = toc.getByRole("button", {
    name: "Show sections for chapter 1",
    exact: true,
  });
  await toggle.click();
  await expect(toc.locator('a[href="/bukhari/1/6"]').first()).toBeVisible();
  await toc
    .getByRole("button", { name: "Hide sections for chapter 1", exact: true })
    .click();
  await expect(toc.locator("tr")).toHaveCount(97);
  await page
    .getByRole("searchbox", { name: "Search chapters", exact: true })
    .fill("Tawḥīd");
  await expect(page.locator(".hu-toc tr")).toHaveCount(59);
  await page.goto("/bukhari/1");
  await expect(page).toHaveURL(/\/bukhari\/1\/1$/);
  const second = page.locator('[data-section-url="/bukhari/1/2"]');
  await page
    .locator(".chapter-stream .hadith-record")
    .first()
    .scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 600));
  await expect(second).toBeAttached();
  await second.evaluate((e) => e.scrollIntoView());
  await expect(page).toHaveURL(/\/1\/2$/);
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/\/1\/1$/);
});
test("history footnote markers resolve to the matching passage and back", async ({
  page,
}) => {
  for (const url of ["/yqsirah:1", "/yqsirah/1"]) {
    await page.goto(url);
    const markers = page.locator(".footnote-ref a");
    await expect(markers.first()).toHaveText("[1]");
    expect(
      await markers.evaluateAll((links) =>
        links.every((a) =>
          document.getElementById((a as HTMLAnchorElement).hash.slice(1)),
        ),
      ),
    ).toBe(true);
    const marker = markers.first(),
      back = await marker.getAttribute("id");
    await marker.hover();
    await expect(page.getByRole("tooltip")).toContainText("God willing");
    await marker.click();
    await expect(page.locator(":target")).toContainText("God willing");
    await page.locator(":target .footnote-backref").first().click();
    await expect(page.locator(":target")).toHaveAttribute("id", back!);
  }
});
test("independent homepage reminder and single hadith language, grades and references", async ({
  page,
}) => {
  await page.goto("/");
  const reminder = page.locator(".home-reading-layout .hadith-record");
  await expect(reminder.locator(".record-chain a").first()).toBeVisible();
  const refreshed = page.waitForResponse(
    (r) => r.url().includes("/library-reminder") && r.ok(),
  );
  await page.getByRole("button", { name: "Another reminder" }).click();
  await refreshed;
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.goto("/bukhari:1");
  await page
    .locator("#reading > .hadith-record")
    .getByRole("button", { name: "Hide Arabic", exact: true })
    .click();
  await expect(
    page.locator("#reading > .hadith-record section[lang=ar]"),
  ).toHaveCount(0);
  await page
    .locator("#reading > .hadith-record")
    .getByRole("button", { name: "Show Arabic", exact: true })
    .click();
  await expect(
    page.locator("#reading > .hadith-record section[lang=ar]"),
  ).toBeVisible();
  await expect(page.locator("#grades")).toContainText("Agreed Upon");
  await expect(page.locator("#narrators")).toContainText("عمر");
  await expect(page.locator("#also a")).toHaveCount(4);
  await expect(page.locator("#explanations details").first()).toBeVisible();
  await expect(page.locator("#similar a").first()).toBeVisible();
});

test("share card opens with both languages and can export a PNG without publishing", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "canShare", { value: () => false }),
  );
  await page.goto("/bukhari:1");
  await page
    .locator("#reading > .hadith-record")
    .getByRole("button", { name: "Share", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Share hadith" });
  await expect(dialog).toContainText("intentions");
  await expect(dialog.locator('[lang="ar"]').first()).toBeVisible();
  await dialog.getByRole("button", { name: "Edit text" }).click();
  await expect(dialog.locator("h2[contenteditable=true]")).toBeVisible();
  const download = page.waitForEvent("download");
  await dialog
    .getByRole("button", { name: "Share image", exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe("bukhari-1.png");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).not.toBeVisible();
});
