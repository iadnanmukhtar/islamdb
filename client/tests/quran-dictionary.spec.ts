import { expect, test } from "@playwright/test";

test("dictionary cards replace a retired Tafsir and keep the chosen replacement", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("quranTafsirAlias", "maani");
  });
  const requests: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path.includes("/pages/quran/tafsir/")) requests.push(path);
  });
  await page.goto("/quran/dictionary/طغى");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const dialog = page.locator("dialog.ayah-dialog[open]");
  const tafsir = dialog.getByRole("button", { name: "Tafsir", exact: true });
  const picker = dialog.locator(".book-switch-picker");
  await page.getByRole("button", { name: "View translations of Quran 20:24" }).click();
  await tafsir.click();
  await expect(dialog.locator(".ayah-dialog-heading strong")).toHaveText("Ṭā Hā 20:24");
  const source = dialog.locator(".ayah-dialog-source");
  await expect(source.locator(".quran-study-ending")).toBeVisible();
  await expect(source).not.toContainText("20:24");
  await expect(dialog.locator(".tafsir-commentary").first()).toBeVisible();
  await expect(picker.locator("summary")).toContainText("Mokhtasar");
  await expect(dialog.getByLabel("Open full page")).toHaveAttribute("href", "/quran/tafsir/mokhtasar/quran:20:24");
  expect(requests.some(path => path.includes("/maani/"))).toBe(false);
  await picker.locator("summary").click();
  await picker.getByRole("link", { name: /Ibn Kathir/ }).click();
  await expect(picker.locator("summary")).toContainText("Ibn Kathir");
  await dialog.getByLabel("Close", { exact: true }).click();
  await page.getByRole("button", { name: "View translations of Quran 20:43" }).click();
  await tafsir.click();
  await expect(dialog.locator(".tafsir-commentary").first()).toBeVisible();
  await expect(dialog.getByLabel("Open full page")).toHaveAttribute("href", "/quran/tafsir/ibn-kathir/quran:20:43");
});

test("a withdrawn Tafsir recovers inside a word lookup without leaving the ayah", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("hadithdb_quran_tafsir_alias", "retired-work");
  });
  await page.route("**/pages/quran/tafsir/retired-work/**", route =>
    route.fulfill({ status: 410, json: { error: "Tafsir not found" } }),
  );
  await page.goto("/quran:20:24");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.locator('.quran-study-hero [data-dictionary-word="طغى"]').first().press("Enter");
  const lookup = page.getByRole("dialog", { name: "Quran Dictionary" });
  await lookup.getByRole("button", { name: "View translations of Quran 20:24" }).click();
  const dialog = page.locator("dialog.ayah-dialog[open]");
  await dialog.getByRole("button", { name: "Tafsir", exact: true }).click();
  await expect(dialog.locator(".tafsir-commentary").first()).toBeVisible();
  await expect(dialog.getByLabel("Open full page")).toHaveAttribute("href", "/quran/tafsir/mokhtasar/quran:20:24");
  expect(await page.evaluate(() => sessionStorage.getItem("hadithdb_quran_tafsir_alias"))).toBe("mokhtasar");
  await dialog.getByLabel("Close", { exact: true }).click();
  await expect(lookup).toBeVisible();
  await expect(page).toHaveURL(/\/quran:20:24$/);
});

for (const width of [1240, 390]) {
  test(`dictionary āyāt credit the displayed text and compare translations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      localStorage.setItem("islamdb-reader-preferences", JSON.stringify({
        translations: { preferredAlias: "en-bridges", disabledAliases: ["en-saheeh-intl"] },
      }));
    });
    await page.goto("/quran/dictionary/طغى");
    const card = page.locator("#dictionary-verses article").filter({ has: page.getByRole("link", { name: "Quran 20:24" }) });
    const translation = card.locator(".quran-related-translation");
    await expect(translation).toContainText("exceeded all limits");
    await expect(translation.locator(".quran-study-attribution")).toHaveText("— Bridges");
    const button = card.getByRole("button", { name: "View translations of Quran 20:24" });
    const reference = card.getByRole("link", { name: "Quran 20:24" });
    await expect(reference).toHaveAttribute("href", "/quran:20:24");
    expect((await button.boundingBox())!.x).toBeLessThan((await reference.boundingBox())!.x);
    const url = page.url();
    await button.click();
    const dialog = page.locator("dialog.ayah-dialog[open]");
    await expect(dialog).toHaveAccessibleName("Translations of Quran 20:24");
    await expect(dialog.locator(".ayah-dialog-heading")).toContainText("Ṭā Hā 20:24");
    await expect(dialog.locator(".ayah-dialog-hero-translation")).toContainText("Bridges");
    const names = dialog.locator(".ayah-translation-entry summary strong");
    await expect(names).toContainText(["Saheeh Int'l", "Bridges"]);
    await dialog.getByLabel("Next ayah").click();
    await expect(dialog).toHaveAccessibleName("Translations of Quran 20:25");
    await expect(dialog.getByLabel("Open full page")).toHaveAttribute("href", "/quran/translations/quran:20:25");
    await dialog.getByLabel("Close", { exact: true }).click();
    await expect(button).toBeFocused();
    await expect(page).toHaveURL(url);
    await page.getByRole("button", { name: "View translations of Quran 20:43" }).click();
    await expect(dialog).toHaveAccessibleName("Translations of Quran 20:43");
    await expect(dialog.locator(".ayah-dialog-hero-translation")).toContainText("Bridges");
  });

  test(`the English gloss sits beside the headword on the page and in the modal at ${width}px`, async ({
    page,
  }) => {
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/quran:2:28");
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-reader-starting",
    );
    await page
      .locator('.quran-study-hero [data-dictionary-word="يحييكم"]')
      .first()
      .press("Enter");
    for (const prefix of ["lookup", "dictionary"]) {
      const layout = page.locator(".dictionary-layout:visible");
      const gloss = layout.locator('header [lang="en"]');
      const meaning = layout.locator("#" + prefix + "-meaning");
      await expect(gloss).toHaveText("he has saved");
      await expect(gloss).toHaveCSS("font-weight", "500");
      await expect(meaning).toContainText("الحياة");
      await expect(meaning).not.toContainText("he has saved");
      await expect(
        layout.getByRole("group", { name: "Meaning languages" }),
      ).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      // Measure one visible render, after lazy āyāt have settled.
      const { left, right, content, arabic } = await layout.evaluate((el) => {
        const bounds = (selector: string) =>
          el.querySelector(selector)!.getBoundingClientRect().toJSON();
        return {
          left: bounds('header [lang="en"]'),
          right: bounds("header strong"),
          content: bounds(".dictionary-columns"),
          arabic: bounds('.dictionary-columns > [lang="ar"]'),
        };
      });
      expect(left.right).toBeLessThan(right.x);
      expect(
        Math.abs(left.y + left.height / 2 - right.y - right.height / 2),
      ).toBeLessThan(1);
      expect(arabic.width).toBeCloseTo(content.width, 0);
      if (prefix === "lookup") {
        await page.getByRole("link", { name: "Open full page" }).click();
        await expect(page.locator("#dictionary-meaning")).toBeVisible();
      }
    }
  });

  test(`Language book and Read & study menu open the dictionary at ${width}px`, async ({
    page,
  }) => {
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/books?tafsir");
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-reader-starting",
    );
    const path = "/quran/dictionary";
    const category = page.locator(".book-catalog-category").filter({
      has: page.getByRole("heading", { name: "Language", exact: true }),
    });
    const link = category.locator('a[href="/quran/dictionary"]');
    await expect(link).toContainText("Quran Dictionary");
    await expect(link).toContainText("مُعْجَمُ كَلِمَاتِ الْقُرْآنِ الْكَرِيمِ");
    if (width >= 992) {
      await expect(
        page.locator('.book-catalog-rail a[href="/quran/dictionary"]'),
      ).toBeVisible();
    }
    await page
      .getByRole("button", { name: "Book details: Quran Dictionary" })
      .click();
    const dialog = page.locator(".book-catalog-dialog");
    await expect(
      dialog.getByRole("link", { name: "Open book" }),
    ).toHaveAttribute("href", path);
    await dialog.getByRole("link", { name: "Language", exact: true }).click();
    await expect(page).toHaveURL(/group=tafsir-language-rhetoric/);
    await link.click();
    await expect(page).toHaveURL(/\/quran\/dictionary$/);
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-reader-starting",
    );
    await page.locator(".dictionary-grid a").first().click();
    await expect(page.locator(".dictionary-layout")).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-reader-starting",
    );
    await page.getByRole("button", { name: "Open menu", exact: true }).click();
    const menu = page.locator("#offcanvas-topnav");
    await expect(menu).toHaveClass(/\bshow\b/);
    const current = menu.locator("li:has(a[href='/books?tafsir']) + li a");
    await expect(current).toHaveText("Quran Dictionary");
    await expect(current).toHaveAttribute("aria-current", "page");
    await current.click();
    await expect(menu).toBeHidden();
    await expect(page).toHaveURL(/\/quran\/dictionary$/);
    await expect(page.locator(".dictionary-grid a").first()).toBeVisible();
  });

  test(`dictionary grid jumps, scrolls into the next letter and preserves search at ${width}px`, async ({
    page,
  }) => {
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/quran/dictionary");
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-reader-starting",
    );
    const alphabet = page.getByRole("navigation", { name: "Browse by letter" });
    const letters = alphabet.getByRole("button");
    const grid = page.locator(".dictionary-grid");
    const links = grid.getByRole("link");
    await expect(letters).toHaveCount(29);
    await expect(letters.first()).toHaveText("ء");
    await expect(letters.nth(1)).toHaveText("ا");
    await expect(grid.locator("h2").first()).toHaveText("ء");
    await expect(letters.first()).toHaveAttribute("aria-current", "location");
    const gloss = links.first().locator('[lang="en"]');
    await expect(gloss).toHaveText(/\S/);
    await expect(gloss).toHaveCSS("text-transform", "lowercase");
    await expect(gloss).toHaveCSS("letter-spacing", "normal");
    await expect(links.first().locator('[lang="ar"]')).toHaveText(/\S/);
    const right = (await links.first().boundingBox())!;
    const next = (await links.nth(1).boundingBox())!;
    if (width > 680) {
      expect(right.x).toBeGreaterThan(next.x);
      expect(right.y).toBe(next.y);
    } else {
      expect(right.x).toBe(next.x);
      expect(right.y).toBeLessThan(next.y);
    }
    await letters.nth(1).click();
    await expect(grid.locator("h2").first()).toHaveText("ا");
    await expect(links.first().locator('[lang="ar"]')).toHaveText(/^[اٱ]/u);
    await alphabet.getByRole("button", { name: "ز" }).click();
    await expect(grid.locator("h2")).toHaveText(["ز"]);
    const top = links.first();
    const href = await top.getAttribute("href");
    await links.last().scrollIntoViewIfNeeded();
    await expect(grid.locator("h2")).toHaveText(["ز", "س"]);
    await expect(top).toHaveAttribute("href", href!);
    await grid
      .locator("h2")
      .last()
      .evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
    await expect(alphabet.locator("[aria-current]")).toHaveText("س");
    await expect(alphabet).toBeInViewport();
    await alphabet.getByRole("button", { name: "ب" }).click();
    await expect(grid.locator("h2").first()).toHaveText("ب");
    const input = page.getByRole("searchbox", {
      name: "Search a word or root",
    });
    await input.fill("صراط");
    await expect(grid).toBeHidden();
    await expect(
      page
        .locator(
          'a.dictionary-result:visible[href$="' +
            encodeURIComponent("صراط") +
            '"]',
        )
        .filter({ hasText: "الصِّرَاطِ" }),
    ).toBeVisible();
    await input.clear();
    await expect(alphabet.locator("[aria-current]")).toHaveText("ب");
    const path = await top.getAttribute("href");
    await top.click();
    await expect(page).toHaveURL(new URL(path!, page.url()).href);
    await expect(page.locator("#dictionary-meaning")).toBeVisible();
    await page.goBack();
    await expect(alphabet.locator("[aria-current]")).toHaveText("ب");
    await expect(top).toHaveAttribute("href", path!);
  });

  test(`dictionary search stays compact and focused after clearing at ${width}px`, async ({
    page,
  }) => {
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/quran/dictionary/طغى");
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-reader-starting",
    );
    const field = page.locator(".dictionary-search:visible");
    const input = field.getByRole("searchbox");
    const ayat = page.locator("#dictionary-verses article");
    await expect(ayat.first()).toBeVisible();
    await expect(
      page.locator("#dictionary-context + #dictionary-verses"),
    ).toBeVisible();
    await expect(
      page.locator(".dictionary-layout a[href^='https:']"),
    ).toHaveCount(0);
    if (width >= 992)
      await expect(
        page.locator(
          'a[href="#dictionary-context"] + a[href="#dictionary-verses"]',
        ),
      ).toBeVisible();
    const first = await ayat.first().elementHandle();
    const height = await field.evaluate((el) => el.clientHeight);
    await input.fill("صراط");
    await expect(page.locator(".dictionary-result").first()).toBeVisible();
    await expect(field).toHaveJSProperty("clientHeight", height);
    await input.selectText();
    await page.keyboard.press("Backspace");
    await expect(ayat.first()).toBeVisible();
    await expect(input).toBeFocused();
    await page.keyboard.insertText("نور");
    await expect(input).toHaveValue("نور");
    await field.getByRole("button", { name: "Clear search" }).click();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("");
    await expect(ayat.first()).toBeVisible();
    expect(await first.evaluate((el) => el.isConnected)).toBe(true);
    await expect(page.locator("#dictionary-quranic p").first()).toBeVisible();
    await expect(page.locator("#dictionary-quranic li")).toHaveCount(0);
    await expect(page.locator("#dictionary-context li").first()).toBeVisible();
  });
}

test("a keyboard lookup scrolls independently, restores focus and opens the canonical page", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran:1:1");
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-reader-starting",
  );
  const word = page
    .locator('.quran-study-hero [data-dictionary-word="الله"]')
    .first();
  const dialog = page.getByRole("dialog", { name: "Quran Dictionary" });
  await word.press("Enter");
  const ayat = dialog.locator("#lookup-verses article");
  await expect(ayat.first()).toBeVisible();
  const body = dialog.locator(".dictionary-modal-body");
  const top = await page.evaluate(() => window.scrollY);
  await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(ayat.nth(5)).toBeAttached();
  const later = ayat.nth(5);
  await expect(later.locator(".quran-study-attribution")).toHaveText(
    "— Saheeh Int'l",
  );
  const translations = later.getByRole("button", { name: /View translations/ });
  const ref = (await later
    .getByRole("link", { name: /^Quran / })
    .getAttribute("href"))!.split("quran:")[1];
  await translations.click();
  const compare = page.getByRole("dialog", {
    name: "Translations of Quran " + ref,
    exact: true,
  });
  await expect(
    compare.locator(".ayah-translation-entry").first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(compare).toHaveCount(0);
  await expect(translations).toBeFocused();
  await expect(translations).toBeInViewport();
  await expect(
    dialog.getByRole("button", { name: "Close", exact: true }),
  ).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(word).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(top);
  await word.press("Enter");
  await dialog.getByRole("link", { name: "Open full page" }).click();
  await expect(page).toHaveURL(
    (url) => decodeURI(url.pathname) === "/quran/dictionary/الله",
  );
  await expect(page.locator("#dictionary-meaning")).toBeVisible();
});

test("single-word suggestions only appear when Quran is in scope", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/bukhari:100");
  await page
    .getByRole("button", { name: "Search the library", exact: true })
    .click();
  const dialog = page.locator(".command-search-dialog");
  const input = dialog.getByRole("searchbox", { name: "Search the library" });
  const suggestion = dialog.locator('a[href*="/quran/dictionary/"]');
  await input.fill("ال ياسين");
  await expect(suggestion).toHaveCount(1);
  await expect(suggestion).toContainText("إِلْ يَاسِينَ");
  await expect(suggestion).toHaveAttribute("href",new RegExp(encodeURIComponent("إلياس")+"$"));
  await input.fill("وهن");
  await expect(suggestion).toHaveCount(2);
  await expect(suggestion.first()).toContainText("Noun");
  await expect(suggestion.last()).toContainText("Verb");
  await input.fill("مَٰلِكِ");
  await expect(suggestion).toHaveAttribute(
    "href",
    new RegExp("/quran/dictionary/" + encodeURIComponent("مالك") + "$"),
  );
  await input.press("Escape");
  await expect(suggestion).toHaveCount(0);
  await dialog.getByRole("button", { name: "Search within Bukhari" }).click();
  await dialog
    .getByRole("searchbox", { name: "Search within Bukhari" })
    .fill("mercy");
  await expect(dialog.locator(".command-search-match").first()).toBeVisible({
    timeout: 15000,
  });
  await expect(suggestion).toHaveCount(0);
});

test("Warsh lookups stay aligned when a corpus word is omitted", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    localStorage.setItem("unlocked-script", "body_warsh");
  });
  await page.goto("/quran:57:24");
  const verse = page.locator('.quran-study-hero [data-script="body_warsh"]');
  const last = verse.locator(".quran-corpus-word").last();
  await expect(last).toHaveAttribute("data-dictionary-word", "الحميد");
  await last.press("Enter");
  await expect(
    page.locator(".dictionary-modal #lookup-verses article").first(),
  ).toBeVisible();
  await expect(
    page.locator(".dictionary-modal .ui-dialog-heading a"),
  ).toHaveAttribute(
    "href",
    new RegExp(
      "/quran/dictionary/" + encodeURIComponent("حميد") + "/adjective$",
    ),
  );
});

test("crossing the previous line to a translation keeps the original lookup", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.setViewportSize({ width: 1050, height: 900 });
  await page.goto("/quran:3:23");
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-reader-starting",
  );
  const word = page
    .locator('.quran-study-hero [data-dictionary-word="يتولى"]')
    .first();
  const popup = page.getByRole("button", { name: "Look up word: turns away" });
  const modal = page.getByRole("dialog", { name: "Quran Dictionary" });
  await word.hover();
  await expect(popup).toBeVisible();
  await expect(popup).toHaveAttribute("title", "View word details");
  const start = (await word.boundingBox())!;
  const end = (await popup.boundingBox())!;
  const y = (start.y + end.y + end.height) / 2;
  expect(y).toBeLessThan(start.y);
  const x = start.x + start.width / 2;
  await page.mouse.move(x, y, { steps: 12 });
  // The gap sits over a word on the previous line. It must be safe to
  // pause here indefinitely, even beyond the hover replacement delay.
  expect(
    await popup.evaluate(
      (el, pos) => el.contains(document.elementFromPoint(pos.x, pos.y)),
      { x, y },
    ),
  ).toBe(true);
  await page.mouse.move(x, end.y + end.height / 2, { steps: 10 });
  await page.mouse.click(x, end.y + end.height / 2);
  await expect(modal.locator("#lookup-meaning")).toBeVisible();
  await expect(
    modal.getByRole("link", { name: "Open full page" }),
  ).toHaveAttribute(
    "href",
    new RegExp("/quran/dictionary/" + encodeURIComponent("تولى") + "$"),
  );
  await page.keyboard.press("Escape");
  await expect(word).toBeFocused();
  await word.hover();
  await expect(popup).toBeVisible();
  const icon = (await popup.locator(".bi-info-circle").boundingBox())!;
  await page.mouse.move(icon.x + icon.width / 2, icon.y + icon.height / 2, {
    steps: 18,
  });
  await page.mouse.down();
  await page.mouse.up();
  await expect(modal.locator("#lookup-meaning")).toBeVisible();
  await expect(page).toHaveURL(/\/quran:3:23$/);
});

test("dictionary aliases redirect and publish the same canonical URL as search", async ({
  page, request, baseURL,
}) => {
  const root = "/quran/dictionary";
  const path = (word: string) => root + "/" + encodeURIComponent(word);
  const canonical = path("الله");
  const variants = ["بالله", "والله", "لله", "فالله", "ولله", "فلله", "أبالله", "آلله", "تالله", "وتالله"];
  for (const word of [...variants, "بِاللَّهِ"]) {
    const response = await request.get(path(word) + "?script=body", { maxRedirects: 0 });
    expect(response.status()).toBe(301);
    expect(response.headers().location).toBe(canonical + "?script=body");
  }
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  const response = await page.goto(path("بالله") + "#dictionary-corpus");
  expect(response?.request().redirectedFrom()).toBeTruthy();
  expect(await response!.text()).toContain('rel="canonical" href="' + baseURL + canonical + '"');
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const link = page.locator('head link[rel="canonical"]');
  await expect(page).toHaveURL(baseURL + canonical + "#dictionary-corpus");
  await expect(link).toHaveAttribute("href", baseURL + canonical);
  await page.locator(".dictionary-page h1 a").click();
  await expect(link).toHaveAttribute("href", baseURL + root);
  await page.getByRole("searchbox").first().fill("بالله");
  const first = page.locator(".dictionary-result:visible").first();
  await expect(first).toHaveAttribute("href", canonical);
  await first.click();
  await expect(page).toHaveURL(baseURL + canonical);
  await expect(link).toHaveAttribute("href", baseURL + canonical);

  // The same alias in the word-page search already points to this route.
  const input = page.getByRole("searchbox", { name: "Search a word or root" });
  await input.fill("بالله");
  await expect(first).toHaveAttribute("href", canonical);
  await first.press("Enter");
  await expect(input).toHaveValue("");
  await expect(page.locator("#dictionary-meaning")).toBeVisible();
  await expect(page).toHaveURL(baseURL + canonical);
});

test("ظلّل keeps the verb's shadda from search and the āyah through its canonical page", async ({
  page, request, baseURL,
}) => {
  const path = (word: string) => "/quran/dictionary/" + encodeURIComponent(word);
  const canonical = path("ظلّل");
  for (const [alias, target] of [
    ["وظللنا", "ظلّل"], ["ظَلَّلَ", "ظلّل"], ["ظُلَل", "ظلة"], ["ظلل", "ظلة"],
    ["فكبر", "كبّر"], ["ففهمناها", "فهّم"], ["تدبر", "تدبّر"],
  ]) {
    const res = await request.get(path(alias), { maxRedirects: 0 });
    expect(res.status()).toBe(301);
    expect(res.headers().location).toBe(path(target));
  }
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran:2:57");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const word = page.locator('.quran-study-hero [data-dictionary-word="وظللنا"]').first();
  await expect(word).toHaveAttribute("data-dictionary-path", canonical);
  await word.press("Enter");
  const link = page.locator(".dictionary-modal[open] .ui-dialog-heading a");
  await expect(link).toHaveAttribute("href", canonical);
  await expect(page.locator("#lookup-verses article mark")).toHaveCount(2);
  await page.goto(canonical);
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", baseURL + canonical);
  await expect(page).toHaveTitle("ظَلَّلَ — to shade | Quran Dictionary · Quran Unlocked");
  await expect(page.locator("#dictionary-corpus")).toContainText("Form II");
  const section = page.locator("#dictionary-verses");
  await expect(section.locator("article mark")).toHaveCount(2);
  for (const ref of ["2:57", "7:160"])
    await expect(section.getByRole("link", { name: "Quran " + ref })).toHaveCount(1);
  const input = page.getByRole("searchbox", { name: "Search a word or root" });
  for (const query of ["وظللنا", "ظلل", "ظلّل"]) {
    await input.fill(query);
    await expect(page.locator(".dictionary-result:visible").first()).toHaveAttribute("href",
      query === "ظلل" ? path("ظلة") : canonical);
  }
});

test("كبّر uses the canonical verb and gloss from the āyah dialog through search and the word page", async ({ page }) => {
  const canonical = "/quran/dictionary/" + encodeURIComponent("كبّر");
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran:74:3");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const word = page.locator('.quran-study-hero [data-dictionary-word="فكبر"]').first();
  await expect(word).toHaveAttribute("data-dictionary-path", canonical);
  await word.press("Enter");
  const header = page.locator(".hadith-details > header");
  const facts = page.locator(".dictionary-facts");
  await expect(facts.locator(".dictionary-root bdi")).toHaveText("ك ب ر");
  await expect(facts.locator(".dictionary-root bdi")).toHaveAttribute("dir", "rtl");
  await expect(header.locator("strong")).toHaveText("كَبَّرَ");
  await expect(header.locator('[lang="en"]')).toHaveText("to magnify");
  await page.goto(canonical);
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await expect(page).toHaveTitle("كَبَّرَ — to magnify | Quran Dictionary · Quran Unlocked");
  await expect(header.locator("strong")).toHaveText("كَبَّرَ");
  await expect(header.locator('[lang="en"]')).toHaveText("to magnify");
  await expect(facts.locator(".badge")).toHaveText(["4 forms", "Root ك ب ر", "4 occurrences", "4 surahs"]);
  const ink = await facts.locator(".badge").evaluateAll(pills => pills.map(pill => getComputedStyle(pill).color));
  expect(ink[1]).not.toBe(ink[0]);
  const analysis = page.locator("#dictionary-corpus tbody tr").first();
  await expect(analysis.locator("td:nth-child(2) bdi")).toHaveCount(2);
  const sizes = await analysis.locator("bdi").evaluateAll(items =>
    items.map(item => getComputedStyle(item).fontSize),
  );
  expect(new Set(sizes).size).toBe(1);
  const marks = page.locator("#dictionary-verses article mark");
  await expect(marks).toHaveCount(4);
  await expect(marks.last()).toHaveText("فَكَبِّرْ");
  const input = page.getByRole("searchbox", { name: "Search a word or root" });
  for (const query of ["كبّر", "to magnify"]) {
    await input.fill(query);
    const result = page.locator(".dictionary-result:visible").first();
    await expect(result).toHaveAttribute("href", canonical);
    await expect(result).toContainText("كَبَّرَ");
    await expect(result).toContainText("to magnify");
  }
});

test("shared lemma routes retain distinct definitions and aggregate references", async ({
  page,
}) => {
  const response = await page.goto("/quran/dictionary/بجهنم");
  expect(response?.request().redirectedFrom()).toBeTruthy();
  expect(decodeURIComponent(new URL(page.url()).pathname)).toBe(
    "/quran/dictionary/جهنم",
  );
  await expect(page.locator(".dictionary-facts")).toContainText(
    "77 occurrences",
  );
  await expect(
    page.locator("#dictionary-meaning .dictionary-form-label"),
  ).toHaveCount(2);
  const corpus = page.locator("#dictionary-corpus");
  await expect(corpus.locator("th")).toHaveText(["Part of speech", "Word parts", "Lemma", "Stem"]);
  await expect(corpus.locator("tbody tr")).toHaveCount(3);
  const genitive = corpus.locator("tbody tr").filter({ hasText: "Genitive" });
  await expect(genitive.locator("td:first-child bdi")).toHaveCount(0);
  await expect(genitive.locator("td:nth-child(2) bdi")).toHaveCount(2);
  await expect(corpus.locator("td:nth-child(2)").filter({ hasText: "—" }).first()).toBeVisible();
  await expect(corpus).toContainText("Proper noun");
  await expect(corpus.locator("a")).toHaveCount(0);
});

test("the word modal groups corpus rows and the Credits page retains the source", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/quran:64:6");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.locator('.quran-study-hero [data-dictionary-word="واستغنى"]').first().press("Enter");
  const corpus = page.locator("#lookup-corpus");
  await expect(corpus.locator("tbody tr")).toHaveCount(1);
  await expect(corpus.locator("td")).toHaveCount(4);
  await expect(corpus.locator("a")).toHaveCount(0);
  const parts = corpus.locator("td:nth-child(2)");
  await expect(parts).toBeVisible();
  await expect(parts.locator(".dictionary-field")).toHaveText("Word parts");
  await expect(parts.locator("bdi")).toHaveCount(1);
  await expect(parts.locator("bdi")).toContainText(" + ");
  const widths = await corpus.locator("td").evaluateAll(cells => cells.map(cell => cell.clientWidth));
  expect(widths[1]).toBe(widths[0]);
  expect(widths[1]).toBeGreaterThan(widths[2]);
  await expect(page.locator("#lookup-verses article")).toHaveCount(4);
  await page.goto("/credits");
  await expect(page.getByRole("link", { name: "Quranic Arabic Corpus", exact: true }))
    .toHaveAttribute("href", "https://corpus.quran.com/");
});

test("a five-part breakdown fits beside the desktop rail", async ({ page }) => {
  await page.setViewportSize({ width: 992, height: 840 });
  await page.goto("/quran/dictionary/أنفق");
  const parts = page.locator("#dictionary-corpus td:nth-child(2) bdi").filter({ hasText: /فَ \+ سَ/ });
  await expect(parts).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const lines = await parts.evaluate(el => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight));
  expect(Math.round(lines)).toBe(1);
});

test("استغنى and واستغنى show the same four highlighted āyāt", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  for (const spelling of ["استغنى", "واستغنى"]) {
    await page.goto("/quran/dictionary/" + spelling);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    expect(decodeURIComponent(new URL(page.url()).pathname)).toBe("/quran/dictionary/استغنى");
    const cards = page.locator("#dictionary-verses article");
    const refs = ["64:6", "80:5", "92:8", "96:7"];
    await expect(cards).toHaveCount(refs.length);
    for (const [i, ref] of refs.entries()) {
      const card = cards.nth(i);
      await expect(card.getByRole("link", { name: "Quran " + ref, exact: true })).toBeVisible();
      await expect(card.locator("mark")).toHaveCount(1);
    }
  }
});

test("supplementary spellings and vocative prefixes open highlighted āyāt", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran/dictionary/لمحي");
  expect(decodeURIComponent(new URL(page.url()).pathname)).toBe("/quran/dictionary/لمحيي");
  await expect(page.locator(".dictionary-facts .badge")).toHaveText(["Root ح ي ي", "2 occurrences", "2 surahs"]);
  const verses = page.locator("#dictionary-verses");
  await expect(verses.getByRole("link", { name: "Quran 30:50" })).toBeVisible();
  await expect(verses.getByRole("link", { name: "Quran 41:39" })).toBeVisible();
  await expect(verses.locator("mark")).toHaveCount(2);

  await page.goto("/quran/dictionary/يا");
  await expect(page.locator(".dictionary-root")).toHaveCount(0);
  await expect(page.locator(".dictionary-facts")).toContainText("361 occurrences");
  await expect(page.locator('a[href="#dictionary-verses"]')).toContainText("358");
  const first = verses.locator("article").first();
  await expect(first.getByRole("link", { name: "Quran 2:21" })).toBeVisible();
  await expect(first.locator("mark")).toHaveText(/^ي/);
});

test("dictionary facts use corpus roots and count attested forms only", async ({ page }) => {
  await page.goto("/quran/dictionary/تستغيثون");
  await expect(page.locator(".dictionary-root bdi")).toHaveText("غ و ث");
  await page.goto("/quran/dictionary/أحيا");
  await expect(page.locator(".dictionary-facts .badge")).toHaveText([
    "24 forms", "Root ح ي ي", "51 occurrences", "28 surahs",
  ]);
  await expect(page.locator('a[href="#dictionary-verses"]')).toContainText("47");
});

test("links back to the current āyah close the word lookup and restore focus", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran:19:4");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const word = page.locator('.quran-study-hero [data-dictionary-word="وهن"]').first();
  const dialog = page.getByRole("dialog", { name: "Quran Dictionary" });
  for (const selector of [".dictionary-reference", "#lookup-verses article > a"]) {
    await word.press("Enter");
    await dialog.locator(selector + '[href="/quran:19:4"]').first().click();
    await expect(dialog).toBeHidden();
    await expect(word).toBeFocused();
    await expect(page).toHaveURL(/\/quran:19:4$/);
  }
});

test("a pending sense change immediately updates the lookup's full-page link", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran:19:4");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.locator('.quran-study-hero [data-dictionary-word="وهن"]').first().press("Enter");
  const dialog = page.getByRole("dialog", { name: "Quran Dictionary" });
  const full = dialog.getByLabel("Open full page");
  await expect(full).toHaveAttribute("href", /\/verb$/);
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route("**/dictionary/**/noun", async route => {
    await promise;
    await route.continue();
  });
  const noun = dialog.getByRole("tab", { name: "Noun" });
  try {
    await noun.click();
    await expect(dialog).toContainText("Loading…");
    await expect(full).toHaveAttribute("href", /\/noun$/);
    await expect(noun).toHaveAttribute("aria-selected", "true");
  } finally {
    resolve();
  }
  await expect(dialog.getByRole("tabpanel", { name: "Noun" })).toBeVisible();
  await expect(full).toHaveAttribute("href", /\/noun$/);
});

test("part-of-speech tabs match Quran contents and keep keyboard focus", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  const open = async (path: string) => {
    await page.goto(path);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  };
  const styles = (selector: string) => page.locator(selector).evaluate(bar => {
    const list = getComputedStyle(bar);
    const tab = getComputedStyle(bar.querySelector('[aria-selected="true"]')!);
    return [
      list.marginTop, list.marginBottom, list.padding, list.backgroundColor, list.borderRadius,
      tab.font, tab.padding, tab.color, tab.backgroundColor, tab.borderBottom,
    ];
  });
  await open("/quran");
  const contents = await styles("#quran-toc-view-tabs");
  await open("/quran/dictionary/وهن/noun");
  expect(await styles("#dictionary-tabs")).toEqual(contents);
  const selected = page.getByRole("tab", { selected: true });
  await selected.press("ArrowRight");
  await expect(page).toHaveURL(/\/verb$/);
  await expect(page.getByRole("tabpanel", { name: "Verb" })).toBeVisible();
  await expect(selected).toBeFocused();

  await open("/quran:19:4");
  await page.locator('.quran-study-hero [data-dictionary-word="وهن"]').first().press("Enter");
  expect(await styles("#lookup-tabs")).toEqual(contents);
  await selected.press("ArrowLeft");
  await expect(page.getByRole("tabpanel", { name: "Noun" })).toBeVisible();
  await expect(selected).toBeFocused();
  await expect(page).toHaveURL(/\/quran:19:4$/);

  await page.setViewportSize({ width: 390, height: 844 });
  await open("/quran/dictionary/من/preposition");
  const tabs = page.locator("#dictionary-tabs");
  await expect(tabs.getByRole("tab")).toHaveCount(5);
  expect(await tabs.evaluate(bar => bar.scrollWidth <= bar.clientWidth &&
    bar.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
});

test("search, tabs and verse lookups distinguish the noun and verb وهن", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran/dictionary");
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-reader-starting",
  );
  await page
    .getByRole("searchbox", { name: "Search a word or root" })
    .fill("وهن");
  const links = page.locator(".dictionary-result:visible");
  await expect(links.first()).toContainText("Noun");
  await expect(links.nth(1)).toContainText("Verb");
  await links.first().click();
  await expect(page).toHaveURL(/\/noun$/);
  await expect(page.locator("#dictionary-corpus")).toContainText("Genitive");
  await expect(page.locator(".dictionary-facts")).toContainText("2 occurrences");
  await expect(page.locator('a[href="#dictionary-verses"]')).toContainText("1");
  await page.getByRole("tab", { name: "Verb", exact: true }).click();
  await expect(page).toHaveURL(/\/verb$/);
  await expect(page.locator(".dictionary-facts")).toContainText("5 occurrences");
  await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", page.url());
  await expect(page.locator("#dictionary-corpus")).toContainText("Perfect");
  await expect(page.locator("#dictionary-corpus")).not.toContainText(
    "Genitive",
  );
  await page.goto("/quran:19:4");
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-reader-starting",
  );
  await page
    .locator('.quran-study-hero [data-dictionary-word="وهن"]')
    .first()
    .press("Enter");
  await expect(
    page.locator('#lookup-tabs [aria-selected="true"]'),
  ).toHaveText("Verb");
  // Wait for the newly opened native dialog to receive pointer events.
  const noun = page.getByRole("tab", { name: "Noun", exact: true });
  await expect(async () => {
    await noun.hover();
    await expect(page.locator("#lookup-tabs button:hover")).toHaveText("Noun", { timeout: 250 });
  }).toPass({ timeout: 5000 });
  await noun.click();
  await expect(page.locator("#lookup-corpus")).toContainText("Genitive");
  await expect(
    page.getByRole("link", { name: "Open full page" }),
  ).toHaveAttribute("href", /\/noun$/);
});

test("dictionary results use the full row for hover, keyboard focus and navigation", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran/dictionary");
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-reader-starting",
  );
  const input = page.getByRole("searchbox", { name: "Search a word or root" });
  await input.fill("ابراهيم");
  const row = page.locator(".dictionary-result:visible").first();
  await expect(row).toContainText("Ibrahim");
  const color = await row.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  await row.hover();
  await expect(row).not.toHaveCSS("background-color", color);
  const hover = await row.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  await input.hover();
  await input.focus();
  await input.press("Tab");
  await expect(row).toBeFocused();
  await expect(row).toHaveCSS("background-color", hover);
  await row.click({ position: { x: 400, y: 10 } });
  await expect(page).toHaveURL(
    new RegExp("/dictionary/" + encodeURIComponent("إبراهيم") + "$"),
  );
  const mini = page.getByRole("searchbox", { name: "Search a word or root" });
  await mini.fill("ال ياسين");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("إِلْ يَاسِينَ");
  await row.click();
  await expect(page).toHaveURL(
    new RegExp("/dictionary/" + encodeURIComponent("إلياس") + "$"),
  );
  const card = page
    .locator("#dictionary-verses article")
    .filter({ has: page.getByRole("link", { name: "Quran 37:130" }) });
  await expect(card.locator("mark")).toHaveCount(1);
  await expect(card.locator("mark")).toHaveText("إِلْ يَاسِينَ");
  await expect(page.locator("#dictionary-corpus")).toContainText(
    "إِلْ يَاسِينَ",
  );
});

test("the istiʿādhah opens the five existing Quran word senses", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran:1:0");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const words = page.locator(".quran-study-hero .quran-corpus-word");
  const targets = ["أعوذ", "الله", "من/preposition", "الشيطان", "رجيم/adjective"];
  await expect(words).toHaveCount(targets.length);
  const dialog = page.getByRole("dialog", { name: "Quran Dictionary" });
  for (const [i, target] of targets.entries()) {
    const path = "/quran/dictionary/" + encodeURI(target);
    await expect(words.nth(i)).toHaveAttribute("data-dictionary-path", path);
    await words.nth(i).press("Enter");
    await expect(dialog.locator("#lookup-corpus")).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Open full page" })).toHaveAttribute("href", path);
    await page.keyboard.press("Escape");
    // The native dialog hides before its close handler clears the lookup.
    await expect(page.locator("dialog.dictionary-modal")).toHaveCount(0);
  }
});

test("37:130 retains the original script in one lookup target", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran:37:130");
  for (const field of ["body", "body_warsh", "body_indopak"]) {
    await page.evaluate(
      (field) => localStorage.setItem("unlocked-script", field),
      field,
    );
    await page.reload();
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    const verse = page
      .locator('.quran-study-hero [data-script="' + field + '"]')
      .first();
    const words = verse.locator(".quran-corpus-word");
    await expect(words).toHaveCount(3);
    const name = words.last();
    await expect(name).toHaveAttribute("data-dictionary-word", "إل ياسين");
    await expect(name).toHaveAttribute(
      "data-dictionary-path",
      new RegExp(encodeURIComponent("إلياس") + "$"),
    );
    await expect(name).toHaveText(
      field === "body_warsh"
        ? "ءَالِ يَاسِينَۖ"
        : field === "body_indopak"
          ? "اِلْيَاسِيْنَ"
          : "إِلْ يَاسِينَ",
    );
    if (field === "body_warsh") {
      // Enter on a reading variant can select Qiraat. Use the dictionary action.
      await name.hover();
      await page.getByRole("button", {name: /^Look up word:/}).click();
    } else await name.press("Enter");
    await expect(page.locator("#lookup-corpus")).toContainText("إِلْ يَاسِينَ");
    await page.keyboard.press("Escape");
  }
  await page.goto("/quran/page/451?script=warsh&ayah=37:130");
  await expect(
    page.locator('[data-dictionary-word="إل ياسين"]:visible').first(),
  ).toHaveText("ءَالِ يَاسِينَۖ");
});

test("the full dictionary result in general search links to its word", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran?q=ابراهيم&b=quran");
  const result = page.locator(".search-result-word").first();
  await expect(result).toContainText("Ibrahim", { timeout: 20000 });
  const color = await result.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  await result.hover();
  await expect(result).not.toHaveCSS("background-color", color);
  await result.click({ position: { x: 8, y: 10 } });
  await expect(page).toHaveURL(
    new RegExp("/dictionary/" + encodeURIComponent("إبراهيم") + "$"),
  );
});
