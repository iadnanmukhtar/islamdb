import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.route("**/api/v1/login/session", (route) =>
    route.fulfill({
      json: {
        user:
          route.request().headers().authorization === "Bearer fixture"
            ? { uid: "fixture" }
            : null,
      },
    }),
  );
});

for (const width of [390, 991, 992, 1280]) {
  test(
    "Settings category navigation and catalog filtering at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.route("**/api/v1/payments/config", (route) =>
        route.fulfill({ json: { enabled: false } }),
      );
      await page.goto("/quran/settings");
      await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
      const nav = page.getByRole("navigation", { name: "Settings sections" });
      const picker = nav.locator("summary");
      const rail = page.getByRole("navigation", {
        name: "Settings categories",
      });
      if (width < 992) {
        await expect(rail).toBeHidden();
        await picker.click();
      } else {
        await expect(rail).toBeVisible();
        await expect(picker).toBeHidden();
      }
      await nav.getByRole("link", { name: "Notebook & storage" }).click();
      await expect(page).toHaveURL(/#storage$/);
      await page.getByRole("button", { name: "Search settings" }).click();
      const search = page.getByRole("searchbox", { name: "Search settings" });
      await search.fill("saheeh int");
      await expect(
        page.getByText("1 matching setting", { exact: true }),
      ).toBeVisible();
      await expect(page.locator(".settings-catalog-entry:visible")).toHaveCount(
        1,
      );
      await expect(
        page.getByRole("button", { name: /Favorite .*Saheeh/i }),
      ).toBeDisabled();
      await search.fill("xyzmissing");
      await expect(
        page.getByText("No matching settings. Try a different search."),
      ).toBeVisible();
      await page.getByRole("button", { name: "Clear search" }).click();
      await expect(page.locator(".settings-row:visible")).toHaveCount(8);
      await expect(page.locator(".settings-row[open]")).toHaveCount(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    },
  );
}
test("signed-in Settings saves script and review limits while preserving account preferences", async ({
  page,
}) => {
  let settings: any = { notebook: { theme: "sage" } };
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  await page.route("**/api/v1/user-settings", (route) => {
    if (route.request().method() === "PUT")
      settings = route.request().postDataJSON().settings;
    return route.fulfill({ json: { settings } });
  });
  await page.goto("/settings");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.locator("summary").filter({ hasText: "Quran script" }).click();
  await page.getByRole("radio", { name: "Indo-Pak" }).check();
  await expect.poll(() => settings.quran?.script).toBe("indo-pak");
  await page.locator("summary").filter({ hasText: "Review sessions" }).click();
  await page.getByLabel("Maximum ayat per session").fill("24");
  await page.getByRole("button", { name: "Save Quran Memorization" }).click();
  await expect.poll(() => settings.memorization?.reviewLimit).toBe(24);
  expect(settings.notebook.theme).toBe("sage");
  await page.reload();
  await expect(
    page.locator("summary").filter({ hasText: "Review sessions" }),
  ).toContainText("24 ayat");
});

test("signed-in catalog and Drive controls reflect saved settings", async ({
  page,
}) => {
  let settings: any = {};
  let copies = false;
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  await page.route("**/api/v1/user-settings", (route) => {
    if (route.request().method() === "PUT")
      settings = route.request().postDataJSON().settings;
    return route.fulfill({ json: { settings } });
  });
  await page.route("**/api/v1/notebook/drive", (route) =>
    route.fulfill({
      json: { configured: true, connected: true, migrated: true },
    }),
  );
  await page.route("**/api/v1/notebook/drive/shadow", (route) => {
    if (route.request().method() === "PUT")
      copies = route.request().postDataJSON().enabled;
    return route.fulfill({ json: { enabled: copies } });
  });
  await page.goto("/settings");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.locator("summary").filter({ hasText: "Reciters" }).click();
  await page.getByRole("button", { name: "Favorite Faris Abbad" }).click();
  await expect.poll(() => settings.audio?.preferredReciter).toBe("abbad");
  await page.getByRole("switch", { name: "Enable Faris Abbad" }).uncheck();
  await expect.poll(() => settings.audio?.disabledReciters).toEqual(["abbad"]);
  expect(settings.audio.preferredReciter).not.toBe("abbad");
  await page.getByRole("button", { name: "Enable all" }).click();
  await expect.poll(() => settings.audio?.disabledReciters).toEqual([]);
  await page.getByRole("button", { name: "Full", exact: true }).click();
  await page.locator("summary").filter({ hasText: "Translations" }).click();
  const entries = page
    .locator(".settings-row")
    .filter({
      has: page.locator("summary strong", { hasText: "Translations" }),
    })
    .locator(".settings-catalog-entry");
  const entry = entries.nth(1);
  const before = await entry.locator("strong").innerText();
  await entry.getByRole("button", { name: /^Reorder / }).press("ArrowDown");
  await expect(entries.nth(2).locator("strong")).toHaveText(before);
  await page.locator("summary").filter({ hasText: "Google Drive" }).click();
  const copySwitch = page.getByRole("switch", { name: /Keep copies/ });
  await copySwitch.click();
  await expect(copySwitch).toBeChecked();
  await expect.poll(() => copies).toBe(true);
});

test("Settings shows source catalog order, bilingual entries and Full-view destinations", async ({
  page,
}) => {
  await page.goto("/settings");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const summary = (label: string) =>
    page
      .locator("summary strong")
      .filter({ hasText: new RegExp("^" + label + "$") });
  await summary("Translations").click();
  const translations = page
    .locator("details.settings-row")
    .filter({ has: summary("Translations") });
  await expect(
    translations.locator(".settings-catalog-text strong").first(),
  ).toHaveText("Saheeh Int'l");
  await expect(translations.locator(".translation-default")).toHaveText("Default");
  await expect(translations.getByText("Khattab", {exact: true})).toHaveCount(0);
  await summary("Reciters").click();
  await page.getByRole("button", { name: "Full", exact: true }).click();
  await expect(
    translations.getByRole("link", { name: "Saheeh Int'l" }),
  ).toHaveAttribute("href", "/quran/en-saheeh-intl");
  await page.getByRole("button", { name: "Search settings" }).click();
  await page
    .getByRole("searchbox", { name: "Search settings" })
    .fill("mokhtasar");
  await expect(page.locator(".settings-subsection:visible")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /Mokhtasar/i })).toHaveCount(2);
  await page
    .getByRole("searchbox", { name: "Search settings" })
    .fill("oldest due");
  await expect(page.getByLabel("Order within each queue")).toBeVisible();
});
test("failed script save restores the selected script and summary", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  await page.route("**/api/v1/user-settings", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({ status: 503, json: { error: "Settings unavailable" } })
      : route.fulfill({ json: { settings: { quran: { script: "warsh" } } } }),
  );
  await page.goto("/settings");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const script = page.locator("summary").filter({ hasText: "Quran script" });
  await script.click();
  await page.getByRole("radio", { name: "Indo-Pak" }).click();
  await expect(
    page.getByText("Settings unavailable", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: "Warsh" })).toBeChecked();
  await expect(script).toContainText("Warsh");
});

for (const width of [390, 1280]) {
  test(
    "Tafsir language disclosure indicators at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.goto("/settings");
      await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
      await page
        .locator("summary strong")
        .filter({ hasText: /^Tafsir$/ })
        .click();
      const groups = page.locator("details.settings-subsection");
      await expect(groups).toHaveCount(2);
      for (const group of await groups.all()) {
        const header = group.locator("summary");
        const angle = () =>
          header.evaluate((el) => getComputedStyle(el, "::after").transform);
        await expect(header).toHaveCSS("list-style-type", "none");
        expect(
          await header.evaluate(
            (el) => getComputedStyle(el, "::after").maskImage,
          ),
        ).not.toBe("none");
        expect(await angle()).toBe("none");
        await header.focus();
        await header.press("Enter");
        await expect(
          group.locator(".settings-catalog-entry").first(),
        ).toBeVisible();
        expect(await angle()).toBe("matrix(-1, 0, 0, -1, 0, 0)");
        await expect(
          page.locator("details.settings-subsection[open]"),
        ).toHaveCount(1);
        await header.press("Space");
        await expect(
          page.locator("details.settings-subsection[open]"),
        ).toHaveCount(0);
      }
      await page.getByRole("button", { name: "Search settings" }).click();
      await page
        .getByRole("searchbox", { name: "Search settings" })
        .fill("mokhtasar");
      await expect(
        page.locator("details.settings-subsection[open]"),
      ).toHaveCount(2);
      await page.getByRole("button", { name: "Clear search" }).click();
      await expect(
        page.locator("details.settings-subsection[open]"),
      ).toHaveCount(0);
    },
  );
}

for (const width of [390, 1280]) {
  test(
    "individual switches and Enable all preserve catalog scope at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.addInitScript(() =>
        sessionStorage.setItem(
          "islamdb-session",
          JSON.stringify({ uid: "fixture", token: "fixture" }),
        ),
      );
      let settings: any = {
        audio: { preferredReciter: "abbad" },
        notebook: { theme: "sage" },
      };
      let failNext = false;
      await page.route("**/api/v1/user-settings", async (route) => {
        if (route.request().method() === "PUT") {
          if (failNext) {
            failNext = false;
            return route.fulfill({
              status: 503,
              json: { error: "Save failed" },
            });
          }
          settings = route.request().postDataJSON().settings;
        }
        return route.fulfill({ json: { settings } });
      });
      await page.goto("/settings");
      await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
      const panel = (name: string) =>
        page
          .locator(".settings-row")
          .filter({
            has: page
              .locator("summary > strong")
              .filter({ hasText: new RegExp("^" + name + "$") }),
          });
      const audio = panel("Reciters"),
        translations = panel("Translations"),
        tafsir = panel("Tafsir");
      const all = (area: typeof audio) =>
        area.getByRole("button", { name: "Enable all", exact: true });
      const open = async (area: typeof audio) =>
        area.locator(":scope > summary").click();
      await open(audio);
      await audio.getByRole("switch", { name: "Enable Faris Abbad" }).uncheck();
      await expect.poll(() => settings.audio.preferredReciter).toBe("juhani");
      await open(translations);
      await expect(
        translations.getByRole("switch", { name: "Enable Saheeh Int'l" }),
      ).toBeDisabled();
      await translations
        .getByRole("switch", { name: "Enable Hilali-Khan" })
        .uncheck();
      await expect
        .poll(() => settings.translations?.disabledAliases)
        .toEqual(["en-hilali-khan"]);
      await open(tafsir);
      await page.getByRole("button", { name: "Search settings" }).click();
      const filter = page.getByRole("searchbox", { name: "Search settings" });
      await filter.fill("mokhtasar");
      const switches = tafsir.getByRole("switch", {
        name: "Enable Mokhtasar",
        exact: true,
      });
      await expect(switches).toHaveCount(2);
      await switches.nth(1).uncheck();
      await expect(switches.first()).not.toBeChecked();
      await expect
        .poll(() => settings.tafsirs?.disabledAliases)
        .toEqual(["mokhtasar"]);
      await page.goto("/quran/translations/quran:6:82");
      const readerSwitch = page.getByRole("checkbox", {
        name: "Show Hilali-Khan",
        exact: true,
      });
      await expect(readerSwitch).toBeVisible();
      await expect(readerSwitch).not.toBeChecked();
      await page.goto("/settings");
      await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
      await page.getByRole("button", { name: "Search settings" }).click();
      await filter.fill("mokhtasar");
      await expect(switches.nth(1)).not.toBeChecked();
      failNext = true;
      await all(tafsir).click();
      await expect(
        page.getByText("Save failed", { exact: true }),
      ).toBeVisible();
      await expect(switches.first()).not.toBeChecked();
      await all(tafsir).click();
      await expect(switches.first()).toBeChecked();
      await expect(switches.nth(1)).toBeChecked();
      await expect.poll(() => settings.tafsirs.disabledAliases).toEqual([]);
      expect(settings.translations.disabledAliases).toEqual(["en-hilali-khan"]);
      expect(settings.audio.disabledReciters).toEqual(["abbad"]);
      await filter.fill("");
      await open(translations);
      await all(translations).click();
      await expect
        .poll(() => settings.translations.disabledAliases)
        .toEqual([]);
      await expect(
        translations.getByRole("switch", { name: "Enable Hilali-Khan" }),
      ).toBeChecked();
      await expect(all(translations)).toBeDisabled();
      await open(audio);
      await all(audio).click();
      await expect.poll(() => settings.audio.disabledReciters).toEqual([]);
      await expect(
        audio.getByRole("switch", { name: "Enable Faris Abbad" }),
      ).toBeChecked();
      expect(settings.notebook.theme).toBe("sage");
      await page.goto("/quran/translations/quran:6:82");
      await expect(readerSwitch).toBeChecked();
    },
  );
}

test("an expired session keeps account switches read-only", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "expired" }),
    ),
  );
  await page.goto("/settings");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.waitForFunction(() => !sessionStorage.getItem("islamdb-session"));
  await page.locator("summary").filter({ hasText: "Reciters" }).click();
  await expect(
    page.getByText("Sign in to choose your favorite reciter."),
  ).toBeVisible();
  await expect(
    page.getByRole("switch", { name: "Enable Faris Abbad" }),
  ).toBeDisabled();
  await expect(page.getByRole("button", { name: "Enable all" })).toBeDisabled();
});

test("notebook uses the saved account color for cards, hover and editing", async ({ page }) => {
  let settings = { notebook: { theme: "paper" } };
  let populated = true;
  await page.addInitScript(() => {
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "fixture", token: "fixture" }));
    localStorage.setItem("islamdb-reader-preferences", JSON.stringify({ notebook: { theme: "note" } }));
  });
  await page.route("**/api/v1/user-settings", route => {
    if (route.request().method() === "PUT") settings = route.request().postDataJSON().settings;
    return route.fulfill({ json: { settings } });
  });
  await page.route("**/api/v1/notebook/cards", route => route.fulfill({ json: {
    notes: populated ? [{ source_key: "general:fixture", title: "Study", markdown: "Text", version: 1 }] : [],
    keys: populated ? ["general:fixture"] : [],
  } }));
  await page.goto("/settings#storage");
  await page.locator("summary").filter({ hasText: "Note appearance" }).click();
  const swatch = page.getByRole("button", { name: /^sage$/i });
  await swatch.click();
  await expect.poll(() => settings.notebook.theme).toBe("sage");
  const paper = await swatch.evaluate(el => getComputedStyle(el).backgroundColor);
  expect(paper).toBe("rgb(232, 238, 229)");

  await page.goto("/notebook");
  const card = page.locator(".notebook-tile");
  await expect(card).toHaveCSS("background-color", paper);
  const open = card.getByRole("button", { name: "Open note: Study" });
  await open.hover();
  await expect(card).not.toHaveCSS("background-color", paper);
  await expect(card).toHaveCSS("--note-edge", "#aebca8");
  await expect(open).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await open.click();
  await expect(page.getByLabel("Live Markdown note")).toBeVisible();
  await expect(page.getByRole("dialog", {name:"Personal note"})).toHaveCSS("background-color", paper);
  populated = false;
  await page.mouse.move(0, 0);
  await page.reload();
  await expect(card.getByRole("button", { name: "Open note: General note" })).toBeVisible();
  await expect(card).toHaveCSS("background-color", paper);
});
