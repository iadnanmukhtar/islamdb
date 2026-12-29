import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("Tafsir words open the dictionary without following the ayah link", async ({ page }) => {
  const path = "/quran/tafsir/mokhtasar/quran:20:24";
  await page.goto(path);
  const ayah = page.locator(`[data-passage-url="${path}"] .tafsir-source-ayah`);
  const word = ayah.locator('[data-dictionary-word="طغى"]');
  await word.hover();
  const tip = page.getByRole("button", { name: "Look up word: (has) transgressed" });
  await expect(tip).toHaveAttribute("title", "View word details");
  await tip.click();
  const lookup = page.getByRole("dialog", { name: "Quran Dictionary" });
  await expect(lookup.locator("#lookup-meaning")).toBeVisible();
  const controls = lookup.getByRole("navigation", { name: "Dictionary controls" });
  await expect(controls.getByRole("link", { name: "Open full page" })).toHaveAttribute(
    "href", "/quran/dictionary/" + encodeURIComponent("طغى"),
  );
  await controls.getByRole("button", { name: "Close" }).click();
  await expect(word).toBeFocused();
  await expect(page).toHaveURL(path);
  await word.press("Enter");
  await expect(lookup).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(word).toBeFocused();
  await ayah.locator(".tafsir-ayah-ending").click();
  await expect(page).toHaveURL(/\/quran:20:24$/);
});

test.describe("touch Tafsir", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("each ayah in a range has its own word lookups and linked reference", async ({ page }) => {
    const path = "/quran/tafsir/maududi/quran:77:8-15";
    await page.goto(path + "?ayah=77%3A11");
    const passage = page.locator(`[data-passage-url="${path}"]`);
    const ayat = passage.locator(".tafsir-source-ayah");
    await expect(ayat.filter({ has: page.locator(".quran-corpus-word") })).toHaveCount(8);
    await expect(ayat.locator(".tafsir-ayah-ending")).toHaveCount(8);
    await expect(ayat.locator("bdi")).toHaveCount(0);
    const selected = ayat.filter({ has: page.locator("a[aria-current]") });
    await expect(selected.locator("a[aria-current]")).toHaveAttribute("href", "/quran:77:11");
    const word = selected.locator('[data-dictionary-word="وإذا"]');
    await word.tap();
    await page.getByRole("button", { name: "Look up word: And when" }).tap();
    const lookup = page.getByRole("dialog", { name: "Quran Dictionary" });
    await expect(lookup.locator("#lookup-meaning")).toBeVisible();
    await lookup.getByRole("button", { name: "Close", exact: true }).tap();
    await expect(word).toBeFocused();
    await expect(word).toBeInViewport();
    await expect(page.getByRole("button", { name: /^Look up word:/ })).toHaveCount(0);
  });
});

for (const width of [390, 1440]) {
  test(`Read & study lists Hadith after All Books and keeps the current passage at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/quran/tafsir/mokhtasar/quran:2:143");
    await expect(page.locator(".tafsir-passage").first()).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.getByRole("button", { name: "Open menu", exact: true }).click();
    const links = page.locator("#offcanvas-topnav .ux-menu-group").first().getByRole("link");
    await expect(links.nth(0)).toHaveText("All Books");
    await expect(links.nth(1)).toHaveText("Hadith");
    await expect(links.nth(1)).toHaveAttribute("href", "/");
    await expect(links.nth(2)).toHaveText("Quran");
    const study = links.nth(3);
    await expect(study).toHaveText("Study by passage");
    await expect(study).toHaveAttribute("href", "/quran:2:143");
    await study.click();
    await expect(page).toHaveURL(/\/quran:2:143$/);
  });

  test(`Easy Tajwid shows the linked video thumbnail beside its caption before the notes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const path = "/quran/tafsir/easy-tajwid/quran:114:1";
    await page.goto(path);
    const body = page.locator(`.tafsir-passage[data-passage-url="${path}"] .tafsir-commentary`);
    const card = body.locator(".markdown-video-preview");
    const source = "https://www.youtube.com/watch?v=Loj4DmcjwVM";
    await expect(body.getByRole("link", { name: "YouTube", exact: true })).toHaveAttribute("href", source);
    await expect(card).toHaveAttribute("href", source);
    const thumbnail = card.locator("img");
    await expect(thumbnail).toHaveAttribute("src", /ytimg\.com\/vi\/Loj4DmcjwVM\//);
    await expect(thumbnail).toBeVisible();
    await expect(card.locator(".markdown-video-play")).toBeHidden();
    await expect(body.locator(".markdown-video-previews + .footnotes-sep")).toBeAttached();
    const image = await thumbnail.boundingBox();
    const caption = await card.getByText("YouTube · Watch video").boundingBox();
    expect(caption!.x).toBeGreaterThan(image!.x + image!.width);
  });

  test(`Ibn Kathir and Tabari preserve the source verse, languages and footnote destinations at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 850 });
    for (const [work, count] of [
      ["ibn-kathir", 138],
      ["tabari", 45],
    ] as const) {
      const path = "/quran/tafsir/" + work + "/quran:1:1";
      await page.goto(path);
      const passage = page.locator(`.tafsir-passage[data-passage-url="${path}"]`);
      await expect(passage.locator(".tafsir-source-ayah > a.tafsir-ayah-ending")).toHaveAttribute(
        "href",
        "/quran:1:1",
      );
      await expect(passage.locator(".footnote-ref")).toHaveCount(count);
      await expect(passage.locator(".footnotes li")).toHaveCount(count);
      await expect(
        passage.locator(".tafsir-commentary section[lang=en] h4"),
      ).toHaveCount(work === "ibn-kathir" ? 6 : 0);
      await expect(
        passage.getByText("Reflect on this tafsir passage"),
      ).toBeVisible();
      await expect(
        passage
          .locator("summary")
          .filter({ hasText: "Reflect on this tafsir passage" }),
      ).toContainText("3");
      await expect(page.getByLabel("Reader mode")).toHaveValue(
        "/quran/tafsir/" + work + "/quran:1:1",
      );
      const marker = passage.locator(".footnote-ref a").first();
      const anchor = await marker.getAttribute("href");
      await marker.click();
      await expect(page).toHaveURL((url) => url.hash === anchor);
      const note = page.locator(anchor!);
      await expect(note).toBeInViewport();
      await note.locator(".footnote-backref").first().click();
      await expect(marker).toBeInViewport();
    }
  });
}

test("the Tafsir stream appends authored ranges, updates the switcher, and stops at the opening passage", async ({
  page,
}) => {
  await page.goto("/quran/tafsir/mokhtasar/quran:1:2");
  const original = page.locator('[data-passage-url$="quran:1:2"]');
  await expect(original).toBeVisible();
  await expect(page.locator(".reading-dock a[rel=prev]")).toBeVisible();
  await page.mouse.wheel(0, -600);
  const previous = page.locator('[data-passage-url$="quran:1:1"]');
  await expect(previous).toHaveCount(0);
  await original.scrollIntoViewIfNeeded();
  await page.evaluate(() =>
    scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: "instant",
    }),
  );
  const next = page.locator('[data-passage-url$="quran:1:3"]');
  await expect(next).toBeAttached();
  await expect(previous).toHaveCount(0);
  await next.evaluate((e) =>
    e.scrollIntoView({ block: "start", behavior: "instant" }),
  );
  await expect(page).toHaveURL(/quran:1:3$/);
  await page.locator(".commentary-book-switcher summary").click();
  await expect(page.locator(".book-switch-item[aria-current]")).toHaveAttribute(
    "href",
    "/quran/tafsir/mokhtasar/quran:1:3",
  );
});

test("empty commentary keeps the verse, reading context and work navigation", async ({
  page,
}) => {
  await page.goto("/quran/tafsir/easy-tajwid/quran:1:1");
  await expect(
    page.getByText("No tafsir text is available for this passage."),
  ).toBeVisible();
  await expect(
    page.locator(".tafsir-source-ayah > a.tafsir-ayah-ending").first(),
  ).toHaveAttribute("href", "/quran:1:1");
  await expect(page.locator(".commentary-book-switcher summary")).toBeVisible();
});

test("signed-in readers can bookmark the tafsir from its commentary footer", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: {uid:"fixture",name:"Fixture reader"} } }));
  let settings: Record<string, any> = {};
  await page.route("**/api/v1/user-settings", async (route) => {
    if (route.request().method() === "PUT")
      settings = route.request().postDataJSON().settings;
    await route.fulfill({ json: { settings } });
  });
  await page.goto("/quran/tafsir/tabari/quran:1:1");
  const bookmark = page
    .locator('[data-passage-url="/quran/tafsir/tabari/quran:1:1"]')
    .getByRole("button", { name: "Bookmark this tafsir" });
  await expect(bookmark).toHaveCount(1);
  await bookmark.click();
  await expect(bookmark).toHaveAttribute("aria-pressed", "true");
  expect(settings.bookmarks.tafsirs).toEqual(["tabari:1:1"]);
  await bookmark.click();
  await expect(bookmark).toHaveAttribute("aria-pressed", "false");
});

test("a failed stream request can be retried without replacing the current passage", async ({
  page,
}) => {
  let attempts = 0;
  await page.route(
    "**/api/v1/pages/quran/tafsir/mokhtasar/quran:1:3",
    (route) => {
      attempts++;
      return attempts === 1
        ? route.fulfill({ status: 503, json: { error: "Unavailable" } })
        : route.continue();
    },
  );
  await page.goto("/quran/tafsir/mokhtasar/quran:1:2");
  await expect(page.locator(".commentary-book-switcher summary")).toBeVisible();
  await expect(page.locator(".reading-dock a[rel=next]")).toBeVisible();
  await page.evaluate(() =>
    scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: "instant",
    }),
  );
  await page.getByRole("alert").getByRole("button", { name: "Retry" }).click();
  await expect(page.locator('[data-passage-url$="quran:1:3"]')).toHaveCount(1);
  await expect(page.locator('[data-passage-url$="quran:1:2"]')).toHaveCount(1);
});

test("canonical redirects retain an in-range focus and recover from a stale focus", async ({
  page,
}) => {
  for (const [requested, expected] of [
    ["114:5", "114:5"],
    ["2:255", "114:2"],
  ]) {
    await page.goto("/quran/tafsir/ibn-kathir/quran:114:2?ayah=" + requested);
    await expect(page).toHaveURL(
      (url) =>
        url.pathname.endsWith("/quran:114:1-6") &&
        url.searchParams.get("ayah") === expected,
    );
    await expect(
      page.locator(".tafsir-source-ayahs a[aria-current]").first(),
    ).toHaveAttribute("href", "/quran:" + expected);
  }
});

test("English-only commentary keeps published footnote permalinks", async ({page}) => {
  const hash = "#tafsir-en-easy-tajwid-588491-fn1";
  await page.goto("/quran/tafsir/easy-tajwid/quran:111:1" + hash);
  const note = page.locator(hash);
  await expect(note).toBeInViewport();
  const back = note.locator(".footnote-backref").first();
  const marker = await back.getAttribute("href");
  await back.click();
  await expect(page.locator(marker!)).toBeInViewport();
  await expect(page).toHaveURL(url => url.hash === marker);
});

for (const width of [390, 1440]) {
  test(`Mokhtasar 2:143 continues within Passage 10 at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/quran/tafsir/mokhtasar/quran:2:143");
    await expect(page).toHaveTitle("2:143 — Mokhtasar — al-Baqarah | Quran Unlocked");
    const passage = page.locator('[data-passage-url$="quran:2:143"]');
    await expect(passage.getByRole("link", { name: "Passage 10", exact: true })).toHaveAttribute(
      "title", "The new promoted community is turned toward the Sacred House built by Abraham",
    );
    await expect(passage.getByRole("button", { name: "Choose surah: al-Baqarah" })).toBeVisible();
    const ayah = passage.locator(".tafsir-source-ayahs a").first();
    await expect(ayah).toHaveCSS("font-family", /^Hafs,/);
    expect(await ayah.evaluate(async el => {
      const faces = await document.fonts.load("400 24px Hafs", el.textContent || "");
      return faces.some(face => face.status === "loaded");
    })).toBe(true);
    await expect(page.locator(".reading-dock a[rel=next]")).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    const next = page.locator('[data-passage-url$="quran:2:144"]');
    await expect(next).toBeAttached();
    await expect(next.locator(".tafsir-source-ayah .quran-corpus-word").first()).toBeAttached();
    await expect(next.locator(".quran-surah-heading")).toHaveCount(0);
    await expect(passage.locator(".chapter-heading-block")).toHaveCount(1);
    await expect(passage.locator('[data-reading-level="3"] h3')).toContainText("2.10.1");
    await expect(passage.getByRole("button", {name: "View translations"})).toHaveCount(0);
    await expect(next.locator('[data-reading-level="2"]')).toHaveCount(0);
    await expect(next.locator('[data-reading-level="3"] h3')).toContainText("2.10.2");
    await expect(next.getByRole("link", { name: "Passage 10", exact: true })).toBeVisible();
    await next.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
    await expect(page).toHaveTitle("2:144 — Mokhtasar — al-Baqarah | Quran Unlocked");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/quran:2:144$/);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", /\/quran:2:144$/);
  });
}

test("Tafsir script changes load the selected typeface and display one verse ending", async ({ page }) => {
  await page.goto("/quran/tafsir/mokhtasar/quran:2:143", { waitUntil: "networkidle" });
  const ayah = page.locator(".tafsir-source-ayah").first();
  const selector = page.locator('select:has(option[value="body_indopak"])').first();
  for (const [script, font, marker] of [
    ["body_indopak", "QuranIndoPak", "۝١٤٣"],
    ["body_warsh", "QuranWarsh", "١٤٣"],
    ["body", "Hafs", "۝١٤٣"],
  ]) {
    await selector.selectOption(script);
    await expect(ayah).toHaveCSS("font-family", new RegExp(font));
    const ending = ayah.locator(".tafsir-ayah-ending");
    await expect(ending).toHaveText(marker);
    expect(await ending.evaluate(el => Array.from(el.childNodes)
      .filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent))).toEqual([marker]);
    expect((await ayah.innerText()).split("١٤٣")).toHaveLength(2);
    expect(await ayah.evaluate(async (el, family) =>
      (await document.fonts.load("400 24px " + family, el.textContent || "")).some(face => face.status === "loaded"), font)).toBe(true);
  }
});

for (const width of [390, 991, 992, 1440]) {
  test(`Tafsir Headings and the book picker remain accessible below the masthead at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 850});
    await page.goto("/quran/tafsir/mokhtasar/quran:2:143");
    await page.evaluate(() => scrollTo({top: 650, behavior: "instant"}));
    const headings = page.locator(".reader-section-nav");
    const rail = page.locator(".chapter-rail");
    if (width < 992) {
      await expect(rail).toBeHidden();
      await expect.poll(() => headings.evaluate(el => Math.round(el.getBoundingClientRect().top -
        document.querySelector(".unlocked-header")!.getBoundingClientRect().bottom))).toBe(0);
      await headings.locator("summary").click();
      await expect(headings.locator("details")).toHaveAttribute("open", "");
      await headings.locator("summary").press("Escape");
    } else {
      await expect(headings).toBeHidden();
      await expect(rail).toBeVisible();
    }
    await page.locator(".commentary-book-switcher summary").click();
    await page.getByRole("button", { name: "Filter tafsirs" }).click();
    await expect(page.getByRole("searchbox", {name: "Filter tafsirs"})).toBeVisible();
  });
}

test("Ibn Kathir shows Arabic and English with one passage discussion", async ({page}) => {
  await page.route("**/api/v1/content-translations/languages", route => route.fulfill({json: {
    enabled: true, features: {tafsir: true},
    languages: [{code: "en", label: "English"}, {code: "ur", label: "Urdu"}, {code: "fr", label: "French"}],
  }}));
  await page.goto("/quran/tafsir/ibn-kathir/quran:1:1");
  const passage = page.locator('[data-passage-url="/quran/tafsir/ibn-kathir/quran:1:1"]');
  await expect(passage.getByRole("button", {name: "Share this item"}).last()).toBeAttached();
  await expect(passage.locator(".tafsir-commentary .prose[lang=en]")).toBeVisible();
  await expect(passage.locator(".tafsir-commentary .prose[lang=ar]")).toBeVisible();
  await expect(passage.locator("[lang=ur]")).toHaveCount(0);
  await expect(passage.locator(".discussion-disclosure")).toHaveCount(1);
  await expect(passage.getByText("Translate this passage")).toHaveCount(0);
  await passage.getByText("Reflect on this tafsir passage").click();
  await expect(passage.getByRole("status").filter({hasText: "sign in to reflect"})).toBeVisible();
});

for (const action of ["Print current page", "Print range"]) {
  test(`Easy Tajwid includes its video thumbnail when using ${action}`, async ({ page }) => {
    await page.addInitScript(() => {
      window.print = () => document.documentElement.setAttribute("data-print-ready", "true");
    });
    await page.goto("/quran/tafsir/easy-tajwid/quran:114:1");
    await expect(page.locator(".book-print-dialog").first()).toBeAttached();
    await page.locator("button[id^=tafsir-print-]").first().evaluate(button => button.click());
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-print-ready", "true");
    await page.emulateMedia({ media: "print" });
    const article = page.locator(".book-printout article").filter({
      has: page.locator('a[href*="Loj4DmcjwVM"]'),
    }).first();
    const card = article.locator(".markdown-video-preview");
    await expect(card).toHaveAttribute("href", "https://www.youtube.com/watch?v=Loj4DmcjwVM");
    await expect(card.locator("img")).toBeVisible();
    await expect(card).toHaveCSS("display", "grid");
    await expect(article.locator(".markdown-video-previews + .footnotes-sep")).toBeAttached();
  });
}
