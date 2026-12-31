import { expect, test, type Page } from "@playwright/test";

async function seedReviewFlags(page: Page, references: string[]) {
  await page.addInitScript(refs => {
    localStorage.setItem("quran-flags:user:memorization-fixture", JSON.stringify(refs));
  }, references);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "memorization-fixture", token: "test" }),
    );
  });
  await page.route("**/api/v1/login/session", (r) =>
    r.fulfill({ json: { user: { uid: "memorization-fixture" } } }),
  );
});

for (const width of [390, 1280])
  test(
    "Practice ayah menu saves assessment and opens review at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      let state = "later",
        version = 0,
        options;
      await page.route("**/api/v1/memorization/**", async (r) => {
        const url = new URL(r.request().url()),
          path = url.pathname.split("/memorization")[1];
        let response = {};
        if (path === "/ayahs")
          response = {
            ayahs: url.searchParams
              .get("refs")!
              .split(",")
              .map((ref) => {
                const [surah_number, ayah_number] = ref.split(":").map(Number);
                return {
                  surah_number,
                  ayah_number,
                  lifecycle_state: ref === "2:49" ? state : "later",
                  row_version: version,
                };
              }),
          };
        else if (path === "/ayahs/2/49/state") {
          expect(r.request().postDataJSON()).toEqual({
            lifecycle_state: "weak",
            expected_version: 0,
          });
          state = "weak";
          version++;
        } else if (path === "/review/sessions") {
          options = r.request().postDataJSON();
          response = { session: { session_id: "custom" } };
        } else if (path === "/review/sessions/custom/next")
          response = {
            ayah: { surah_number: 2, ayah_number: 49, page_number: 8 },
          };
        else if (path.includes("/review/active/"))
          response = { session_id: "custom", attempt_token: "attempt" };
        else if (path === "/surahs/states") response = { surahs: [] };
        await r.fulfill({ json: response });
      });
      await page.goto("/quran/page/8?memorize");
      const sheet = page.locator('[data-mushaf-page="8"]');
      await sheet
        .getByRole("button", { name: "Memorization actions for Quran 2:49" })
        .click();
      const menu = page.getByRole("menu", {
        name: "Memorization actions for Quran 2:49",
      });
      const trigger = sheet.getByRole("button", {
        name: /Memorization actions for Quran 2:49/,
      });
      await expect(menu.getByRole("menuitemradio")).toHaveText([
        "Learn",
        "Hard",
        "Good",
        "Easy",
      ]);
      await menu.getByRole("menuitem", { name: "Flag ayah", exact: true }).click();
      await expect(sheet.locator('[aria-label="Toggle ayah 2:49"]')).toHaveAttribute("data-flagged", "true");
      await trigger.click();
      await expect(menu.getByRole("menuitem", { name: "Unflag ayah" })).toBeVisible();
      const anchor = await trigger.boundingBox(),
        bounds = await menu.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      expect(
        Math.min(
          Math.abs(bounds!.y - anchor!.y - anchor!.height),
          Math.abs(anchor!.y - bounds!.y - bounds!.height),
        ),
      ).toBeLessThan(9);
      await menu.getByRole("menuitem", { name: "Reveal", exact: true }).click();
      await expect(sheet.locator('[data-ayah="2:49"].concealed')).toHaveCount(
        0,
      );
      await trigger.click();
      await menu.getByRole("menuitem", { name: "Hide", exact: true }).click();
      await trigger.press("Enter");
      await expect(
        menu.getByRole("menuitemradio", { name: "Learn", exact: true }),
      ).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect(trigger).toHaveAccessibleName(/Current state: Hard/);
      await page.reload();
      await trigger.click();
      await expect(menu.getByRole("menuitemradio")).toHaveText([
        "Easy",
        "Pause learning",
        "Learn later",
      ]);
      await menu
        .getByRole("menuitem", { name: "Mudhakkir", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toContainText("Quran 2:49");
      await page.getByRole("button", { name: "Cancel" }).click();
      await sheet
        .getByRole("button", { name: "Mudhakkir", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Until I end the session").check();
      await dialog.getByLabel("Passage by passage").check();
      await dialog.getByRole("button", { name: "Start Review" }).click();
      await expect(page).toHaveURL(/page\/8\?review=2:49$/);
      expect(options).toMatchObject({
        mode: "page",
        page_number: 8,
        continue_forward: true,
        review_unit: "passage",
      });
    },
  );

test("Cross-page review restores the entire passage, skips, undoes and pauses", async ({
  page,
}) => {
  let undone = false,
    skipped = false,
    paused = false;
  await page.route("**/api/v1/memorization/**", async (r) => {
    const path = new URL(r.request().url()).pathname.split("/memorization")[1];
    let response = {};
    if (path.includes("/review/active/"))
      response = {
        session_id: "passage",
        attempt_token: "current",
        undoable_review: { attempt_token: "previous" },
        passage: { refs: ["58:6", "58:7"] },
      };
    else if (path === "/ayahs/58/6/reviews") {
      expect(r.request().postDataJSON()).toMatchObject({
        grade: "skip",
        attempt_token: "current",
      });
      skipped = true;
      response = {
        next_review: {
          ayah: { surah_number: 58, ayah_number: 8, page_number: 543 },
        },
      };
    } else if (path.endsWith("/undo")) {
      expect(r.request().postDataJSON()).toEqual({ attempt_token: "previous" });
      undone = true;
      response = {
        ayah: { page_number: 542 },
        surah_number: 58,
        ayah_number: 6,
      };
    } else if (path.endsWith("/pause")) paused = true;
    else if (path.endsWith("/open")) response = { sessions: [] };
    else if (path.endsWith("/stats")) response = { stats: {} };
    await r.fulfill({ json: response });
  });
  await seedReviewFlags(page, ["58:6:1", "58:7", "58:7:1"]);
  await page.goto("/quran/page/542?review=58:6");
  const next = page.locator('[data-mushaf-page="543"]');
  await expect(
    next.locator('[data-ayah="58:7"].concealed').first(),
  ).toBeVisible();
  for (const item of [
    page.locator('[data-flag-ref="58:6:1"]'),
    next.locator('[data-flag-ref="58:7:1"]'),
    next.locator('[aria-label="Toggle ayah 58:7"]'),
  ]) await expect(item).toHaveAttribute("data-flagged", "true");
  await expect(next.locator('[data-flag-ref="58:7:1"]')).toHaveCSS("color", "rgba(0, 0, 0, 0)");
  await page.getByRole("button", { name: "Reveal", exact: true }).click();
  await expect(next.locator('[data-ayah="58:7"].concealed')).toHaveCount(0);
  await expect(next.locator('[data-flag-ref="58:7:1"]')).toHaveAttribute("data-flagged", "true");
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page).toHaveURL(/page\/543\?review=58:8/);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page).toHaveURL(/page\/542\?review=58:6/);
  await page.getByRole("button", { name: "Pause Session" }).click();
  await expect(
    page.getByRole("heading", { name: "Memorization progress" }),
  ).toBeVisible();
  expect(skipped && undone && paused).toBe(true);
});

test("Practice offers manual reveal and has no recitation upload endpoint", async ({ page, request }) => {
  await page.goto("/quran/page/8?memorize");
  const header = page.locator('[data-mushaf-page="8"] header').first();
  await expect(header.getByRole("button", { name: "Reveal one ayah" })).toBeVisible();
  await expect(page.getByRole("button", { name: /check.*recitation/i })).toHaveCount(0);
  for (const base of ["/quran/api/memorization", "/api/v1/memorization"]) {
    const response = await request.post(base + "/pages/8/transcribe", {
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(response.status()).toBe(404);
  }
});

test("Progress filters by stage and Juz and opens the first Learning ayah", async ({
  page,
}) => {
  await page.route("**/api/v1/memorization/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith("/progress/groups"))
      return r.fulfill({
        json: {
          progress: { learning: 2, core: 1 },
          groups: [
            {
              group_type: "page",
              surah_number: 2,
              surah_name: "al-Baqarah",
              page_number: 8,
              start_reference: "2:49",
              juz_numbers: [1],
              counts: { learning: 2 },
              stage_start_references: { learning: "2:53" },
              stage_start_pages: { learning: 8 },
            },
            {
              group_type: "surah",
              surah_number: 112,
              surah_name: "al-Ikhlas",
              page_number: 604,
              start_reference: "112:1",
              juz_numbers: [30],
              counts: { core: 1 },
            },
          ],
        },
      });
    return r.fulfill({
      json: { sessions: [], stats: { today: "2026-11-30" }, ayahs: [] },
    });
  });
  await page.goto("/quran/review");
  await page.getByRole("button", { name: /Learning.*2/ }).click();
  await expect(page.getByRole("link", { name: "Whole surah" })).toHaveCount(0);
  await page.getByRole("button", { name: "Filter memorization progress" }).click();
  await page
    .getByRole("searchbox", { name: "Filter memorization progress" })
    .fill("juz 1");
  await page.getByRole("link", { name: "Page 8", exact: true }).click();
  await expect(page).toHaveURL(/page\/8\?memorize&learningRef=2%3A53/);
  await expect(
    page.locator('[data-ayah="2:53"].mudhakkir-learning-target').first(),
  ).toBeVisible();
});

for (const [route, width] of [
  ["/quran/page/8?memorize", 390],
  ["/quran/review", 1280],
] as const) {
  test(
    "Get Started selects a surah and begins review from " + route,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 720 });
      await page.route("**/api/v1/memorization/**", async (r) => {
        const path = new URL(r.request().url()).pathname;
        if (path.endsWith("/onboarding"))
          expect(r.request().postDataJSON()).toEqual({
            learning_surah: 112,
            learning_ayah_count: 4,
          });
        const json = path.endsWith("/sessions")
          ? { session: { session_id: "fixture" } }
          : path.endsWith("/next")
            ? { ayah: { surah_number: 112, ayah_number: 1, page_number: 604 } }
            : { ayahs: [], surahs: [], sessions: [], stats: {}, groups: [] };
        await r.fulfill({ json });
      });
      await page.goto(route);
      await page.getByRole("button", { name: "Get Started" }).click();
      const dialog = page.getByRole("dialog", {
        name: "Get started memorizing",
      });
      const search = dialog.getByRole("combobox", {
        name: "Surah to memorize",
      });
      const start = dialog.getByRole("button", { name: "Start Review" });
      await expect(search).toBeFocused();
      await expect(dialog.getByRole("option")).toHaveCount(12);
      await search.press("Escape");
      await expect(dialog.getByRole("listbox")).toBeHidden();
      await start.click();
      await expect(dialog.getByRole("status")).toHaveText(
        "Choose a surah from the suggestions.",
      );
      await search.fill("unknown surah");
      await expect(dialog.getByRole("listbox")).toBeHidden();
      for (const term of ["ikhlas", "الإخلاص", "١١٢"]) {
        await search.fill(term);
        await expect(dialog.getByRole("option")).toHaveCount(1);
      }
      if (width === 390) await dialog.getByRole("option").click();
      else {
        await search.press("ArrowDown");
        await search.press("Enter");
      }
      await expect(search).toHaveValue(/^112\. /);
      await expect(dialog.getByRole("listbox")).toBeHidden();
      await Promise.all([
        page.waitForRequest(
          (r) =>
            r.url().endsWith("/memorization/onboarding") &&
            r.method() === "POST",
        ),
        start.click(),
      ]);
      await expect(page).toHaveURL(/page\/604\?review=112:1/);
    },
  );
}

test("Practice keeps each surah title centered beside its assessment control", async ({
  page,
}) => {
  await page.route("**/api/v1/memorization/**", (r) =>
    r.fulfill({
      json: {
        ayahs: [
          { surah_number: 112, ayah_number: 1, lifecycle_state: "later" },
        ],
        surahs: [],
      },
    }),
  );
  await page.goto("/quran/page/604?memorize");
  const headers = page.locator('[data-mushaf-page="604"] .surah-header');
  await expect(headers).toHaveCount(3);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const header of await headers.all()) {
      const picker = header.getByRole("combobox");
      await expect(picker).toBeVisible();
      const frame = (await header.boundingBox())!;
      const title = (await header.locator("img").boundingBox())!;
      const control = (await picker.boundingBox())!;
      expect(
        Math.abs(title.x + title.width / 2 - (frame.x + frame.width / 2)),
      ).toBeLessThan(1);
      expect(control.x).toBeGreaterThan(title.x + title.width);
      expect(control.x + control.width).toBeLessThanOrEqual(
        frame.x + frame.width,
      );
    }
  }
});

test("Signed-in dashboard shows session choices, activity details and responsive progress", async ({
  page,
}) => {
  let state = "weak";
  await page.route("**/api/v1/memorization/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/groups/state")) {
      expect(route.request().postDataJSON()).toEqual({
        group_key: "page:8",
        lifecycle_state: "core",
      });
      state = "core";
    }
    const response = path.endsWith("/open")
      ? {
          sessions: [
            {
              session_id: "session",
              is_active: true,
              session_mode: "page",
              review_page_number: 8,
              remaining_count: 2,
            },
          ],
        }
      : path.endsWith("/stats")
        ? {
            stats: {
              today: "2026-12-01",
              activity: [{ date: "2026-12-01", reviews: 2, seconds: 30 }],
            },
          }
        : {
            progress: { [state]: 2 },
            groups: [
              {
                group_key: "page:8",
                group_type: "page",
                unit_label: "Page 8",
                page_number: 8,
                surah_number: 2,
                surah_name: "al-Baqarah",
                member_count: 3,
                counts: { [state]: 2 },
                start_reference: "2:49",
                average_stability: 3.25,
              },
            ],
          };
    await route.fulfill({ json: response });
  });
  await page.goto("/quran/review?help");
  await page
    .getByRole("link", { name: "Open my memorization progress" })
    .click();
  const unit = page.locator(".mudhakkir-progress-unit");
  await expect(unit).toContainText("3.3d");
  const today = page.getByRole("button", {
    name: /2 āyāt reviewed in 30 seconds/,
  });
  await today.click();
  await expect(today).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "Continue Mudhakkir", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Continue Page 8 Mudhakkir" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Surah Review" }).click();
  const dialog = page.getByRole("dialog", { name: "Start Review" });
  await dialog.getByRole("combobox").fill("ikhlas");
  await dialog.getByRole("option").click();
  await expect(dialog.getByRole("combobox")).toHaveValue(/^112\./);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await unit.evaluate((el) => getComputedStyle(el).display)).toBe(
      width === 390 ? "grid" : "table-row",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await unit.getByRole("button", { name: /Change state for/ }).click();
  await unit.getByRole("button", { name: "Easy", exact: true }).click();
  await expect(page.getByRole("button", { name: /Easy.*2/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /Easy.*2/ })).toBeVisible();
  await page.getByRole("button", { name: "Filter memorization progress" }).click();
  await page
    .getByRole("searchbox", { name: "Filter memorization progress" })
    .fill("unmatched");
  await expect(
    page.getByText("No memorization groups match this view."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(unit).toBeVisible();
});

test("Regular Review announces launch and centers the Mushaf and its context", async ({
  page,
}) => {
  let allowStart!: () => void;
  const pending = new Promise<void>((resolve) => {
    allowStart = resolve;
  });
  await page.route("**/api/v1/memorization/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let response: object = { sessions: [], groups: [], stats: {} };
    if (path.endsWith("/sessions/active")) {
      await pending;
      response = { session: null };
    }
    if (path.endsWith("/review/sessions"))
      response = { session: { session_id: "regular" } };
    if (path.endsWith("/next"))
      response = { ayah: { surah_number: 2, ayah_number: 40, page_number: 7 } };
    if (path.includes("/review/active/"))
      response = { session_id: "regular", attempt_token: "current" };
    await route.fulfill({ json: response });
  });
  await seedReviewFlags(page, ["2:37:10", "2:37", "2:40:1", "2:40"]);
  await page.goto("/quran/review");
  await page.getByRole("button", { name: "Start Review", exact: true }).click();
  await page
    .getByRole("button", { name: "Regular Review", exact: true })
    .click();
  try {
    await expect(page.getByText("Starting your review…")).toBeInViewport();
  } finally {
    allowStart();
  }
  await expect(page).toHaveURL(/page\/7\?review=2:40/);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator(".quran-practice-continuity [data-flagged]")).toHaveCount(2);
    await expect(page.locator('[data-mushaf-page="7"] [data-flagged]')).toHaveCount(2);
    for (const element of [
      page.locator(".quran-practice-continuity .quran-mushaf-sheet"),
      page.locator('[data-mushaf-page="7"]'),
      page.locator(".mudhakkir-grade-controls"),
    ]) {
      await expect(element).toBeVisible();
      const rect = (await element.boundingBox())!;
      expect(Math.abs(rect.x + rect.width / 2 - width / 2)).toBeLessThan(1);
    }
  }
});

test("Mid-review ayah menu opens a passage and saves the selected ayah state", async ({
  page,
}) => {
  let state = "review",
    version = 3;
  await page.route("**/api/v1/memorization/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let result: object = {};
    if (path.endsWith("/ayahs"))
      result = {
        ayahs: [
          {
            surah_number: 2,
            ayah_number: 38,
            lifecycle_state: state,
            row_version: version,
          },
        ],
      };
    else if (path.endsWith("/ayahs/2/38/state")) {
      expect(route.request().postDataJSON()).toEqual({
        lifecycle_state: "suspended",
        expected_version: 3,
      });
      state = "suspended";
      version++;
    } else if (path.includes("/review/active/"))
      result = { session_id: "regular", attempt_token: "current" };
    await route.fulfill({ json: result });
  });
  await page.goto("/quran/page/7?review=2:40");
  const trigger = page.getByRole("button", {
    name: /Memorization actions for Quran 2:38/,
  });
  await trigger.click();
  const menu = page.getByRole("menu", {
    name: "Memorization actions for Quran 2:38",
  });
  await expect(menu.getByRole("menuitem")).toHaveText(["Play", "Mudhakkir", "Flag ayah"]);
  await expect(menu.getByRole("menuitemradio")).toHaveText([
    "Easy",
    "Pause learning",
    "Learn later",
  ]);
  await menu.getByRole("menuitem", { name: "Mudhakkir" }).click();
  await expect(page.getByRole("dialog")).toContainText("Quran 2:38");
  await page.getByRole("button", { name: "Cancel" }).click();
  await trigger.click();
  await menu.getByRole("menuitemradio", { name: "Pause learning" }).click();
  await expect(trigger).toHaveAccessibleName(/Paused/);
  await page.reload();
  await trigger.click();
  await expect(
    menu.getByRole("menuitemradio", { name: "Pause learning" }),
  ).toHaveAttribute("aria-checked", "true");
});

for (const width of [390, 1280]) {
  test(
    "Review preserves ayah state through reveal, grade failure and next card at " +
      width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const finalGrade = width === 390 ? "Again" : "Easy";
      let finishSave!: () => void;
      const saving = new Promise<void>((resolve) => { finishSave = resolve; });
      let submissions = 0;
      await page.route("**/api/v1/memorization/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        let response: object = {};
        if (path.endsWith("/ayahs")) {
          response = {
            ayahs: ["weak", "review", "core", "learning"].map(
              (lifecycle_state, index) => ({
                surah_number: 2,
                ayah_number: 38 + index,
                lifecycle_state,
              }),
            ),
          };
        } else if (path.includes("/review/active/")) {
          response = {
            session_id: "regular",
            attempt_token: "current",
            session_progress: {
              completed: 2,
              queued: 5,
              relearning_completed: 1,
              weak_queued: 2,
              core_completed: 1,
              core_queued: 3,
            },
          };
        } else if (path.endsWith("/ayahs/2/40/reviews")) {
          expect(route.request().postDataJSON()).toMatchObject({
            session_id: "regular",
            attempt_token: "current",
            grade: submissions === 0 ? "hard" : finalGrade.toLowerCase(),
          });
          if (++submissions === 1)
            return route.fulfill({
              status: 503,
              json: { error: "Unable to save grade" },
            });
          await saving;
          response = {
            next_review: {
              ayah: { page_number: 7, surah_number: 2, ayah_number: 41 },
            },
          };
        }
        await route.fulfill({ json: response });
      });
      await page.goto("/quran/page/7?review=2:40");
      const word = (ayah: number) =>
        page
          .locator('.quran-practice-word[data-ayah="2:' + ayah + '"]')
          .first();
      const dock = page.locator(".mudhakkir-grade-controls");
      const reveal = dock.getByRole("button", { name: "Reveal", exact: true });
      await expect(reveal).toBeEnabled();
      await expect(word(40)).toHaveAttribute("data-memorization-state", "core");
      const background = (ayah: number) =>
        word(ayah).evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(
        new Set(await Promise.all([38, 39, 40, 41].map(background))).size,
      ).toBe(4);
      const cardColor = await background(40);
      await expect(word(40)).toHaveCSS("color", "rgba(0, 0, 0, 0)");
      const summary = page.locator(
        ".quran-practice-footer .mudhakkir-session-summary",
      );
      await expect(summary.getByRole("heading")).toHaveText(
        "Session progress 2/5 āyāt",
      );
      await expect(summary.locator(".ux-pill")).toHaveText([
        "Hard 1/2",
        "Easy 1/3",
      ]);
      await reveal.click();
      await expect(dock.getByRole("button", { name: "Again" })).toBeFocused();
      await expect(word(40)).not.toHaveCSS("color", "rgba(0, 0, 0, 0)");
      await expect(word(41)).toHaveClass(/concealed/);
      expect(await background(40)).toBe(cardColor);
      await expect(
        page.getByLabel("Translation of Quran 2:40"),
      ).toBeInViewport();
      const grades = dock.locator(".btn:not(.mudhakkir-icon-action)");
      expect(
        new Set(
          await grades.evaluateAll((buttons) =>
            buttons.map((el) => getComputedStyle(el).backgroundColor),
          ),
        ).size,
      ).toBe(4);
      const hard = dock.getByRole("button", { name: "Hard", exact: true });
      await hard.click();
      await expect(reveal).toBeEnabled();
      await expect(word(40)).toHaveClass(/concealed/);
      await expect(dock.getByRole("status")).toBeVisible();
      await reveal.click();
      await expect(dock.getByRole("status")).toHaveCount(0);
      await dock.getByRole("button", { name: finalGrade, exact: true }).click();
      const notice = page.locator(".mudhakkir-review-notice");
      try {
        await expect(notice).toHaveText("Saving your grade…");
        const rect = (await notice.boundingBox())!;
        expect(Math.abs(rect.x + rect.width / 2 - width / 2)).toBeLessThan(1);
        expect(Math.abs(rect.y + rect.height / 2 - 422)).toBeLessThan(1);
        await notice.evaluate((element) => {
          window.addEventListener("pagehide", () => {
            sessionStorage.setItem("grade-notice-on-exit", element.isConnected && element.checkVisibility()
              ? element.textContent!.trim() : "");
          }, { once: true });
        });
      } finally {
        finishSave();
      }
      await expect(page).toHaveURL(/review=2:41/);
      expect(await page.evaluate(() => sessionStorage.getItem("grade-notice-on-exit"))).toBe("Loading your next ayah…");
      await expect(notice).toHaveCount(0);
      await expect(reveal).toBeEnabled();
      await expect(word(41)).toHaveClass(/mudhakkir-target/);
      await expect(word(41)).toHaveClass(/concealed/);
      expect(submissions).toBe(2);
    },
  );
}
