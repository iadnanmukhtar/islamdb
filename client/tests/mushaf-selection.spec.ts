import { editMode } from "./editor-session";
import { expectPageTurn, openMushafPage } from "./page-turn";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({context})=>{
  await context.addInitScript(()=>sessionStorage.setItem("sunnah-seen","1"));
});

for (const width of [390, 800, 1440]) {
  test(
    "Mushaf translation, ayah selection and page alignment at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openMushafPage(page, "/quran/page/21");
      const fullscreen = width > 600;
      const reader = page.locator(
        fullscreen ? ".quran-mushaf-book" : ".quran-mushaf-stream",
      );
      if (fullscreen)
        await page
          .locator('[data-mushaf-page="21"] .quran-mushaf-opener')
          .click();
      const word = reader.locator('button[data-ayah="2:135"]').nth(4);
      await word.hover();
      await expect(page.getByRole("button", { name: /^Look up word:/ })).toHaveText("Christians");
      await word.click();
      const marquee = reader.getByRole("complementary", {
        name: "Translation of Quran 2:135",
      });
      await expect(marquee).toContainText("Follow our faith");
      await expect(
        marquee.locator(".quran-mushaf-marquee-credit").first(),
      ).toContainText("Saheeh Int'l");
      expect(
        await marquee
          .locator(".quran-mushaf-marquee-track")
          .evaluate((el) => el.getAnimations().length),
      ).toBe(1);
      const selected = reader.locator(
        '[data-ayah="2:135"].quran-study-selected',
      );
      await expect(selected).toHaveCount(
        await reader.locator('[data-ayah="2:135"]').count(),
      );
      if (fullscreen) {
        const numbers = reader.locator(".quran-mushaf-page-number");
        const bottom = (selector: string) =>
          reader
            .locator(selector)
            .evaluateAll((elements) =>
              elements.map((el) => el.getBoundingClientRect().bottom),
            );
        await expect(numbers).toHaveText(["21", "22"]);
        for (const selector of [
          ".quran-mushaf-page-number",
          ".quran-mushaf-sheet",
        ]) {
          const [odd, even] = await bottom(selector);
          expect(Math.abs(odd - even)).toBeLessThan(1);
        }
        expect(
          (await marquee.boundingBox())!.y +
            (await marquee.boundingBox())!.height,
        ).toBeCloseTo(await page.evaluate(() => innerHeight), 0);
        const margins = reader.locator(".quran-mushaf-passages").first();
        await expect(margins.getByRole("link").first()).toHaveText(
          "God’s hue and the faith of Abraham",
        );
        await expect(margins.getByRole("link").first()).toHaveCSS("color","rgba(33, 37, 41, 0.75)");
      }
      await word.click();
      await expect(marquee).toHaveCount(0);
      await expect(selected).toHaveCount(0);
      await word.click();
      await expect(marquee).toBeVisible();
      await reader.locator(".quran-mushaf-sheet").first().click({ position: { x: 3, y: 3 } });
      await expect(reader.getByRole("button", { name: "Word details" })).toHaveCount(0);
    },
  );
}

for (const source of ["ayah number", "caret", "full-screen word details"]) {
  test(`Mushaf Study from the ${source} opens the selected ayah in place`, async ({ page }) => {
    await page.setViewportSize({ width: source === "ayah number" ? 390 : 1280, height: 844 });
    await openMushafPage(page, "/quran/page/21");
    if (source === "full-screen word details") {
      await page.locator('[data-mushaf-page="21"] .quran-mushaf-opener').click();
      const book = page.getByRole("dialog", { name: "Full-screen Mushaf" });
      await book.locator('button[data-ayah="2:137"]').first().click();
      await book.getByRole("button", { name: "Word details" }).click();
      await book.getByRole("link", { name: "Study by ayah" }).click();
    } else {
      const trigger = source === "caret" ? "More" : "Ayah";
      await page.getByLabel(trigger + " actions for Quran 2:137", { exact: true }).click();
      const study = page.getByRole("menuitem", { name: "Study", exact: true });
      await expect(study).toHaveAttribute("href", "/quran:2:137");
      await expect(study).toHaveAttribute("aria-haspopup", "dialog");
      if (source === "caret") await study.press("Enter");
      else await study.click();
    }
    const modal = page.getByRole("dialog", { name: "Ayah study", exact: true });
    const label = modal.locator(".quran-study-hero-translation sup").first();
    await expect(label).toHaveText("2:137");
    await expect(modal.getByRole("tab", { name: "Qiraat" })).toBeVisible();
    const scroll = await page.evaluate(() => window.scrollY);
    await modal.getByRole("tab", { name: "Qiraat" }).click();
    await expect(modal.getByRole("tabpanel")).toBeVisible();
    expect(await modal.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (source === "caret") {
      await modal.getByRole("link", { name: "Next ayah" }).click();
      await expect(label).toHaveText("2:138");
      await modal.getByRole("link", { name: "Previous ayah" }).click();
      await expect(label).toHaveText("2:137");
      await page.keyboard.press("Escape");
    } else {
      await modal.getByRole("button", { name: "Close ayah study" }).click();
    }
    await expect(modal).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await expect(page).toHaveURL(/\/quran\/page\/21$/);
    if (source === "full-screen word details")
      await expect(page.getByRole("dialog", { name: "Full-screen Mushaf" })).toBeVisible();
  });
}

test("Mushaf Translations still opens the selected ayah in a dialog", async ({ page }) => {
  await openMushafPage(page, "/quran/page/21");
  await page.getByLabel("More actions for Quran 2:137", { exact: true }).click();
  await page.getByRole("menuitem", { name: "Translations" }).click();
  await expect(page.getByRole("dialog", { name: "Translations of Quran 2:137" })).toBeVisible();
  await expect(page).toHaveURL(/\/quran\/page\/21$/);
});

test("Scrolling updates the Mushaf URL and preserves passage ink on appended sheets", async ({ page }) => {
  await openMushafPage(page, "/quran/page/2?script=uthmani&ayah=2:2");
  const historyLength = await page.evaluate(() => history.length);
  const sheet = (n: number) => page.locator(`.quran-mushaf-stream article[data-mushaf-page="${n}"]`);
  for (const [n, brown, plain] of [[3, "2:6", "2:8"], [4, "2:17", "2:21"]] as const) {
    await page.locator(".quran-mushaf-stream > [role=status]").scrollIntoViewIfNeeded();
    await sheet(n).evaluate(el => el.scrollIntoView());
    await expect(page).toHaveURL(new RegExp("/quran/page/" + n + "$"));
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp("/quran/page/" + n + "$"));
    const word = sheet(n).locator(`button[data-ayah="${brown}"]`).first();
    const marker = sheet(n).locator(`[data-ayah="${brown}"] .quran-study-ending`);
    await expect(word).toHaveCSS("color", "rgb(139, 69, 19)");
    await expect(marker).toHaveCSS("color", "rgb(139, 69, 19)");
    await word.hover();
    await expect(word).toHaveCSS("color", "rgb(139, 69, 19)");
    await expect(sheet(n).locator(`button[data-ayah="${plain}"]`).first()).not.toHaveCSS("color", "rgb(139, 69, 19)");
  }
  await sheet(3).evaluate(el => el.scrollIntoView());
  await expect(page).toHaveURL(/\/quran\/page\/3$/);
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  await page.reload();
  await expect(page.locator(".quran-mushaf-stream article").first()).toHaveAttribute("data-mushaf-page", "3");
  await page.locator(".unlocked-brand").click();
  await expect(page).toHaveURL(/\/quran$/);
  await page.locator('.site-mode-switcher a[aria-label="Mushaf"]').click();
  await expect(page).toHaveURL(/\/quran\/page\/3$/);

});

test("Full-screen Mushaf page turns update the URL and reopen at that page", async ({ page }) => {
  await openMushafPage(page, "/quran/page/21?script=uthmani");
  await page.locator('[data-mushaf-page="21"] .quran-mushaf-opener').click();
  await page.getByRole("button", {name:"Next spread"}).click();
  await expect(page).toHaveURL(/\/quran\/page\/23$/);
  const book = page.locator(".quran-mushaf-book");
  await expect(book.locator(".quran-mushaf-page-number").first()).toHaveText("23");
  await expect(page).toHaveTitle(/^Quran mushaf page 23 \| Ayat /);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", /\/quran\/page\/23$/);
  await book.getByRole("button", {name:"Close full-screen Mushaf"}).click();
  await expect(page.locator(".quran-mushaf-stream article").first()).toHaveAttribute("data-mushaf-page", "23");
  await expect(page).toHaveURL(/\/quran\/page\/23$/);
});

test("Page 551 uses reader link colors and aligns its facing-page margins", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMushafPage(page, "/quran/page/551");
  const footer = page.getByRole("navigation", { name: "Passages on page 551" });
  await expect(footer.getByRole("link").first()).toHaveCSS("color", "rgb(24, 93, 150)");
  await page.locator('[data-mushaf-page="551"] .quran-mushaf-opener').click();
  const book = page.locator(".quran-mushaf-book");
  for (const width of [1440, 1080, 800]) {
    await page.setViewportSize({ width, height: 900 });
    const text = book.locator(".quran-mushaf-leaf .quran-mushaf-ayah-line");
    const separator = book.locator(".surah-header").first();
    await expect(separator).toBeVisible();
    const size = (await separator.boundingBox())!;
    const line = (await text.first().boundingBox())!;
    expect(size.width / size.height).toBeCloseTo(1120 / 110.25, 1);
    expect(size.width).toBeCloseTo(Math.min(line.width, line.height * 0.9 * 1120 / 110.25), 0);
    const even = (await book.locator('[data-mushaf-page="552"] .quran-mushaf-ayah-line').first().boundingBox())!;
    expect(line.x - even.x - even.width).toBeGreaterThan(line.height * 1.25);
    for (const leaf of await book.locator(".quran-mushaf-leaf").all()) {
      const notes = leaf.locator(".quran-mushaf-passages");
      await expect(notes.getByRole("link").first()).toHaveCSS("color", "rgba(33, 37, 41, 0.75)");
      if (width >= 1050) {
        const row = (await leaf.locator(".quran-mushaf-ayah-line").first().boundingBox())!;
        const note = (await notes.locator("span").first().boundingBox())!;
        const lineHeight = await notes.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
        expect(Math.abs(note.y + lineHeight / 2 - row.y - row.height / 2)).toBeLessThan(1);
      }
    }
  }
});

test("The full-screen Mushaf turns the leaf around the spine in both directions", async ({page}) => {
  await page.emulateMedia({reducedMotion: "no-preference"});
  await openMushafPage(page, "/quran/page/21");
  await page.locator('[data-mushaf-page="21"] .quran-mushaf-opener').click();
  const book = page.locator(".quran-mushaf-book");
  const first = book.locator(".quran-mushaf-page-number").first();
  await expect(first).toHaveText("21");
  await expect(book.locator("[data-page-turn]")).toHaveCount(0);
  await book.getByRole("button", {name:"Next spread"}).click();
  await expectPageTurn(page, "right");
  await expect(first).toHaveText("23");
  await page.keyboard.press("ArrowRight");
  await expectPageTurn(page, "left");
  await expect(first).toHaveText("21");
  await page.emulateMedia({reducedMotion: "reduce"});
  await book.getByRole("button", {name:"Next spread"}).click();
  await expect(first).toHaveText("23");
  await expect(book.locator("[data-page-turn]")).toHaveCount(0);
});

for (const fullScreen of [false, true]) {
  test("Mushaf selection stays silent until Play is chosen in " + (fullScreen ? "full screen" : "single-page view"), async ({ page }) => {
    const requested: string[] = [];
    await page.route("**/quran-audio/passage?*", route => {
      const query = new URL(route.request().url()).searchParams;
      const verseKey = query.get("s") + ":" + query.get("from");
      requested.push(verseKey);
      return route.fulfill({json: {audio: [{verseKey, url: "/sample.mp3", startMs: 12000, endMs: 18000}]}});
    });
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.play = function () {
        document.documentElement.dataset.cuedSeconds = String(this.currentTime);
        return Promise.resolve();
      };
    });
    await page.goto("/quran/page/21", {waitUntil: "networkidle"});
    if (fullScreen) await page.locator(".quran-mushaf-opener").first().click();
    const reader = page.locator(fullScreen ? ".quran-mushaf-book" : ".quran-mushaf-stream");
    for (const ayah of [139, fullScreen ? 144 : 137]) {
      const reference = "2:" + ayah;
      await reader.locator('button[data-ayah="' + reference + '"]').nth(1).click();
      await expect(reader.getByRole("complementary", {name:"Translation of Quran " + reference})).toBeVisible();
      expect(requested).toHaveLength(0);
    }
    await reader.getByRole("button", {name: "Word details"}).click();
    await reader.getByRole("button", {name: "Play selected ayah"}).click();
    await expect(page.locator("html")).toHaveAttribute("data-cued-seconds", "12");
    expect(requested).toEqual([fullScreen ? "2:144" : "2:137"]);
  });
}

test("Reading modes retain the selected ayah across a spread and practice", async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  const mode = (label: string) => page.locator(".site-mode-switcher").getByRole("link", {name: label, exact: true});
  await page.goto("/quran:2:135", {waitUntil: "networkidle"});
  await expect(mode("Mushaf")).toHaveAttribute("href", /ref=2%3A135/);
  await mode("Mushaf").click();
  const sheet = page.locator('.quran-mushaf-stream article[data-mushaf-page="21"]');
  await expect(sheet).toBeVisible();
  await expect(mode("Study")).toHaveAttribute("href", "/quran:2:135");
  await sheet.locator(".quran-mushaf-opener").click();
  const book = page.getByRole("dialog", {name: "Full-screen Mushaf"});
  const secondLeaf = book.locator('[data-mushaf-page="22"] button[data-ayah="2:145"]').first();
  await secondLeaf.click();
  await book.getByRole("button", {name: "Close full-screen Mushaf"}).click();
  await expect(mode("Study")).toHaveAttribute("href", "/quran:2:145");
  await mode("Practice").click();
  await expect(page.locator('[data-mushaf-page="22"] header').getByRole("button", {name: "Reveal one ayah"})).toBeVisible();
  await expect(mode("Study")).toHaveAttribute("href", "/quran:2:145");
  await page.locator('[data-mushaf-page="22"] header').getByRole("button", {name: "Reveal one ayah"}).click();
  await expect(page.locator('button[data-ayah="2:145"].concealed')).toHaveCount(0);
  await expect(page.locator('button[data-ayah="2:144"].concealed').first()).toBeVisible();
  await page.getByRole("button", {name: "Toggle ayah 2:144", exact: true}).click();
  await mode("Mushaf").click();
  await expect(page.locator(".quran-mushaf-stream")).toBeVisible();
  await expect(mode("Study")).toHaveAttribute("href", "/quran:2:144");
  await mode("Study").click();
  await expect(page).toHaveURL(/\/quran:2:144$/);
});

test("The mobile mode picker carries a practice ayah into Study and back", async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await openMushafPage(page, "/quran/page/22?memorize&ayah=2:145");
  const picker = page.getByLabel("Reader mode");
  await expect(picker.locator("option", {hasText: "Study"})).toHaveAttribute("value", "/quran:2:145");
  await picker.selectOption({label: "Study"});
  await expect(page).toHaveURL(/\/quran:2:145$/);
  await expect(picker.locator("option", {hasText: "Practice"})).toHaveAttribute("value", /ref=2%3A145/);
  await picker.selectOption({label: "Practice"});
  await expect(page.locator('[data-mushaf-page="22"] header').getByRole("button", {name: "Reveal one ayah"})).toBeVisible();
  await expect(picker.locator("option", {hasText: "Study"})).toHaveAttribute("value", "/quran:2:145");
});

for (const fullScreen of [false, true]) {
  test("Recitation turns the Mushaf page without restarting audio in " + (fullScreen ? "a spread" : "single-page view"), async ({ page }) => {
    await page.addInitScript(() => {
      window.Audio = class {
        paused = false;
        seeking = false;
        currentTime = 0;
        onplaying?: () => void;
        ontimeupdate?: () => void;
        play() {
          const html = document.documentElement;
          html.dataset.playCount = String(Number(html.dataset.playCount || 0) + 1);
          this.onplaying?.();
          return Promise.resolve();
        }
        constructor() {
          window.addEventListener("test-media-time", event => {
            this.currentTime = (event as CustomEvent<number>).detail;
            this.ontimeupdate?.();
          });
        }
        pause() { this.paused = true; }
        load() {}
        removeAttribute() {}
      } as unknown as typeof Audio;
    });
    await page.goto("/quran/page/21", {waitUntil: "networkidle"});
    if (fullScreen) await page.locator(".quran-mushaf-opener").first().click();
    const reader = page.locator(fullScreen ? ".quran-mushaf-book" : ".quran-mushaf-stream");
    const response = page.waitForResponse(r => r.url().includes("/quran-audio/passage?"));
    await reader.getByRole("button", {name: fullScreen ? "Play spread" : "Play page", exact: true}).first().click();
    const {audio} = await (await response).json();
    await expect(page.locator("html")).toHaveAttribute("data-play-count", "1");
    const word = reader.locator('button.quran-mushaf-word[aria-label^="Select word"]').first();
    await word.hover();
    await expect(page.getByRole("button", { name: /^Look up word:/ })).toBeVisible();
    for (const [number, key] of [[22, "2:142"], [23, "2:146"]] as const) {
      const position = audio.find((clip: {verseKey: string}) => clip.verseKey === key).startMs / 1000 + 0.01;
      await page.evaluate(time => window.dispatchEvent(new CustomEvent("test-media-time", {detail: time})), position);
      await expect(page).toHaveURL(new RegExp("/quran/page/" + number + "$"));
      await expect(page.getByRole("button", { name: /^Look up word:/ })).toHaveCount(0);
      const sheet = reader.locator('article[data-mushaf-page="' + number + '"]');
      await expect(sheet.locator('[data-ayah="' + key + '"].quran-study-selected').first()).toBeInViewport();
      await expect(page.locator("html")).toHaveAttribute("data-play-count", "1");
    }
  });
}

for (const mobile of [true, false]) {
  test.describe(mobile ? "Touch Mushaf" : "Full-screen Mushaf", () => {
    test.use({
      viewport: { width: mobile ? 390 : 1440, height: 900 },
      hasTouch: mobile,
    });

    test("the entire translation opens the selected word and preserves the page", async ({ page }) => {
      await openMushafPage(page, "/quran/page/21");
      if (!mobile)
        await page.locator('[data-mushaf-page="21"] .quran-mushaf-opener').click();
      const reader = page.locator(mobile ? ".quran-mushaf-stream" : ".quran-mushaf-book");
      const word = reader.locator('button[data-ayah="2:135"]').nth(4);
      const popup = page.locator(".quran-word-translation:popover-open");
      const modal = page.getByRole("dialog", { name: "Quran Dictionary" });
      if (mobile) await word.tap();
      else await word.hover();
      await expect(popup).toContainText("Christians");
      await expect(popup).toHaveAttribute("title", "View word details");
      await expect(popup.locator(".bi-info-circle")).toBeVisible();
      const position = { x: 14, y: 20 };
      if (mobile) await popup.tap({ position });
      else await popup.click({ position });
      await expect(modal).toBeVisible();
      await expect(modal.getByRole("link", { name: "Open full page" })).toHaveAttribute(
        "href", new RegExp("/quran/dictionary/" + encodeURIComponent("نصارى") + "$"),
      );
      const controls = modal.getByRole("navigation", { name: "Dictionary controls" });
      const close = controls.getByRole("button", { name: "Close", exact: true });
      const expand = controls.getByRole("link", { name: "Open full page" });
      await expect(close).toBeFocused();
      const expandBox = (await expand.boundingBox())!;
      const closeBox = (await close.boundingBox())!;
      expect(closeBox).toMatchObject({ width: expandBox.width, height: expandBox.height, y: expandBox.y });
      expect(closeBox.x).toBeGreaterThan(expandBox.x);
      await expect(modal.locator("#lookup-meaning")).toBeVisible();
      const before = await close.boundingBox();
      await modal.locator(".dictionary-modal-body").evaluate(el => el.scrollTop = el.scrollHeight);
      await page.keyboard.press("ArrowRight");
      await expect(close).toBeInViewport();
      expect((await close.boundingBox())?.y).toBe(before?.y);
      if (mobile) await close.tap();
      else await page.keyboard.press("Escape");
      await expect(modal).toHaveCount(0);
      await expect(word).toBeFocused();
      await expect(popup).toHaveCount(0);
      await expect(page).toHaveURL(/\/quran\/page\/21/);
    });
  });
}

test("Mushaf removes only the default script and keeps explicit scripts", async ({page}) => {
  await page.addInitScript(() => localStorage.setItem("unlocked-script", "body_indopak"));
  await openMushafPage(page, "/quran/page/21?script=uthmani&check=1#keep");
  await expect(page).toHaveURL(/page\/21\?check=1#keep$/);
  const selector = page.getByLabel("Quran script", {exact:true});
  await expect(selector.first()).toHaveValue("body");
  await selector.first().selectOption("body_indopak");
  await expect(page).toHaveURL(/script=indo-pak/);
  await selector.first().selectOption("body");
  await expect(page).not.toHaveURL(/script=/);
  await expect(page).toHaveURL(/check=1.*#keep$/);
});

test("first ayah selection keeps the Mushaf visible in edit mode", async ({page}) => {
  await editMode(page);
  await openMushafPage(page, "/quran/page/21");
  const word = page.locator('button[data-ayah="2:135"]').nth(4);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/pages/quran/*/quran:2:135", async route => {
    await pending;
    await route.fallback();
  });
  const requested = page.waitForRequest("**/pages/quran/*/quran:2:135");
  await word.click();
  await requested;
  try {
    await expect(word).toBeVisible({timeout: 1000});
    await expect(word).toHaveClass(/quran-study-selected/);
  } finally {
    release();
  }
  await expect(page.getByRole("complementary", {name: "Translation of Quran 2:135"})).toBeVisible();
});

for (const [query, field] of [
  ["riwayah=khalaf-hamzah", "body"],
  ["riwayah=qunbul", "body"],
  ["riwayah=warsh", "body_warsh"],
  ["script=indo-pak", "body_indopak"],
]) {
  test("Mushaf Study preserves the page text for " + query, async ({ page }) => {
    await openMushafPage(page, "/quran/page/586?" + query);
    const sheet = page.locator('[data-mushaf-page="586"]');
    const words = sheet.locator('button[data-ayah="81:23"]');
    await expect(words.first()).toBeVisible();
    await sheet.getByLabel("More actions for Quran 81:23", { exact: true }).click();
    await page.getByRole("menuitem", { name: "Study", exact: true }).click();
    const modal = page.locator(".mushaf-study");
    const arabic = modal.locator(`.arabic [data-script="${field}"]`).first();
    await expect(arabic.locator("[data-quran-copy]")).toHaveText(await words.allTextContents());
    if (query.includes("khalaf")) {
      await expect(arabic.locator("[data-riwayah-layer]").first()).toHaveText("وَّلَقَدْ");
    }
    if (query.includes("qunbul")) {
      await modal.getByRole("link", { name: "Next ayah" }).click();
      await expect(arabic.locator(".riwayah-small-zha")).toHaveAttribute("aria-label", /ظَ/);
    }
  });
}

test("Mushaf Study retains Khalaf across pages", async ({ page }) => {
  await openMushafPage(page, "/quran/page/586?riwayah=khalaf-hamzah");
  await page.getByLabel("More actions for Quran 81:29", { exact: true }).click();
  await page.getByRole("menuitem", { name: "Study", exact: true }).click();
  const modal = page.locator(".mushaf-study");
  const reading = page.waitForResponse(r => r.url().endsWith("/reader/quran/riwayah/khalaf-hamzah/587"));
  await modal.getByRole("link", { name: "Next ayah" }).click();
  expect((await reading).ok()).toBe(true);
  await expect(modal.locator(".quran-study-hero-translation sup").first()).toHaveText("82:1");
  await expect(modal.locator(".arabic .quran-study-ending").first()).toHaveText("۝١");
  await modal.getByRole("link", { name: "Previous ayah" }).click();
  await expect(modal.locator(".arabic .quran-study-ending").first()).toHaveText("۝٢٩");
});

test("Qunbul word rules open the matching Study comparison", async ({page}) => {
  await openMushafPage(page, "/quran/page/1?riwayah=qunbul");
  const sheet = page.locator('[data-mushaf-page="1"]');
  const word = sheet.locator('button[data-ayah="1:6"][data-riwayah-layer]');
  await expect(word).not.toHaveAttribute("title", /.+/);
  await word.hover();
  const tip = page.locator(".riwayah-tip");
  await expect(tip).toContainText("بالسين");
  await expect(tip).toContainText("Read the ṣād as sīn");
  await sheet.getByLabel("More actions for Quran 1:6", { exact:true }).click();
  await page.getByRole("menuitem", { name:"Study", exact:true }).click();
  const modal = page.locator(".mushaf-study");
  const panel = modal.locator(".ayah-recitations");
  await expect(panel).toHaveCount(0);
  await modal.locator(".arabic [data-riwayah-layer]").hover();
  await expect(modal.locator(".riwayah-tip")).toContainText("بالسين");
  await modal.locator(".arabic [data-riwayah-layer]").click();
  await expect(panel.locator("[data-selected]")).toContainText("Ḥafṣ");
  await modal.getByRole("link", {name:"Next ayah"}).click();
  await expect(panel.locator(".riwayah-forms")).toHaveCount(3);
  await expect(panel.locator(".riwayah-forms").last()).toBeVisible();
  await modal.locator(".arabic [data-riwayah-layer]").last().click();
  await expect(panel.locator("[data-selected]")).toContainText("عَلَيْهِمُ");
  await expect(modal.locator(".ayah-qiraat [aria-pressed=true]")).toHaveAttribute("aria-label", /الكلمة 7 /);
  await expect(modal.locator(".ayah-qiraat")).toContainText("صلة ميم الجمع");
  await expect(panel).not.toContainText("صلة ميم الجمع");
});

test.describe("Touch riwayah rules", () => {
  test.use({ viewport: {width:390, height:850}, hasTouch:true });
  test("Warsh keeps the native script and shows rule details on tap", async ({page}) => {
    await openMushafPage(page, "/quran/page/1?riwayah=warsh");
    const sheet = page.locator('[data-mushaf-page="1"]');
    await sheet.locator('button[data-ayah="1:4"][data-riwayah-layer]').tap();
    await expect(page.locator(".riwayah-tip")).toContainText("Omit the alif");
    await sheet.getByLabel("More actions for Quran 1:4", {exact:true}).press("Enter");
    await page.getByRole("menuitem", { name:"Study", exact:true }).tap();
    const modal = page.locator(".mushaf-study");
    const word = modal.locator('.arabic [data-script="body_warsh"] [data-riwayah-layer]');
    await expect(word).toHaveCSS("font-family", /QuranWarsh/);
    await expect(word).toHaveCSS("color", "rgb(179, 8, 79)");
    await word.tap();
    await expect(modal.locator(".riwayah-tip")).toContainText("حذف الألف");
    await expect(modal.locator(".ayah-recitations [data-selected] .riwayah-forms")).toContainText("Ḥafṣ");
  });
});
