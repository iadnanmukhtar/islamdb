import { expect, test } from "@playwright/test";

for (const width of [1240, 390]) {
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
    new RegExp("/quran/dictionary/" + encodeURIComponent("الحميد") + "$"),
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
    new RegExp("/quran/dictionary/" + encodeURIComponent("يتولى") + "$"),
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
