import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function signedInSession(page: Page, uid: string, token: string) {
  await page.addInitScript(session => sessionStorage.setItem("islamdb-session", JSON.stringify(session)), { uid, token });
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { uid } } }));
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    // Scope clipboard contents to this page even when tests run concurrently.
    let copied = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => { copied = value; },
        readText: async () => copied,
      },
    });
  });
});

function chooser(page: Page) {
  return page.getByRole("dialog", { name: "Share", exact: true });
}

async function expectEnglishSpacing(editor: Locator) {
  const paragraph = editor.locator('.hadith-share-body section[lang="en"] .hadith-share-text p').first();
  // Inline paragraphs can report the right line-height while the parent pushes lines apart.
  const { spacing, expected } = await paragraph.evaluate(element => {
    const range = document.createRange();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const gaps: number[] = [];
    while (walker.nextNode()) {
      range.selectNodeContents(walker.currentNode);
      const lines = Array.from(range.getClientRects());
      for (let i = 1; i < lines.length; i++) {
        const gap = lines[i].top - lines[i - 1].top;
        if (gap > 0) gaps.push(gap);
      }
    }
    const inner = element.closest(".hadith-share-card-inner")!;
    gaps.sort((a, b) => a - b);
    return {
      spacing: gaps[Math.floor(gaps.length / 2)] / Number(getComputedStyle(inner).zoom),
      expected: parseFloat(getComputedStyle(element).fontSize) * 1.34,
    };
  });
  expect(Math.abs(spacing - expected)).toBeLessThan(1);
}

async function copiedFrom(page: Page, button: string) {
  await chooser(page).getByRole("button", { name: button, exact: true }).click();
  return page.evaluate(() => navigator.clipboard.readText());
}

test("a virtual report keeps its own link, social destinations and bilingual post", async ({ page }) => {
  await page.goto("/riyad:1");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const trigger = page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true });
  await trigger.click();
  const dialog = chooser(page);
  await expect(dialog).toContainText("The value of deeds");
  const url = await copiedFrom(page, "Copy link");
  expect(new URL(url).pathname).toBe("/riyad:1");
  for (const label of ["Facebook", "WhatsApp", "Telegram", "Threads", "X", "Reddit"]) {
    const link = dialog.getByRole("link", { name: label, exact: true });
    expect(decodeURIComponent((await link.getAttribute("href"))!)).toContain(url);
    await expect(link).toHaveAttribute("target", "_blank");
  }
  const text = await copiedFrom(page, "Text");
  expect(text).toMatch(/The value of deeds[\s\S]*إِنَّمَا[\s\S]*I heard[\s\S]*riyad:1\s+hadithunlocked\.com$/);
  await dialog.getByRole("button", { name: "Post", exact: true }).click();
  const composer = page.locator("dialog[open]").last();
  await expect(composer.getByRole("textbox", { name: "Post text" })).toBeVisible();
  const caption = composer.getByRole("textbox", { name: "Post text" });
  await expect(composer.locator(".cm-lineNumbers")).toBeVisible();
  const value = await caption.evaluate(el => el instanceof HTMLTextAreaElement ? el.value : el.textContent);
  expect(value).toMatch(/إِنَّمَا[\s\S]*I heard[\s\S]*— riyad:1$/);
  await expect(composer.getByRole("link").filter({ hasText: "The value of deeds" })).toHaveAttribute("href", /\/riyad:1$/);
  await composer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(composer).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("sharing contains reader arrows and preserves native image editing keys", async ({ page }) => {
  await page.goto("/bukhari:2");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true }).click();
  const share = chooser(page);
  await expect(share).toBeVisible();
  await page.evaluate(() => {
    window.addEventListener("keydown", event => {
      if (event.key.startsWith("Arrow")) document.body.dataset.readerArrow = event.key;
    });
  });
  async function checkDialogArrows() {
    for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"])
      await page.keyboard.press(key);
    await expect(page).toHaveURL(/\/bukhari:2$/);
    await expect(page.locator("body")).not.toHaveAttribute("data-reader-arrow");
  }
  await share.getByRole("button", { name: "Image", exact: true }).focus();
  await checkDialogArrows();
  await share.getByRole("button", { name: "Image", exact: true }).click();
  const image = page.getByRole("dialog", { name: "Share hadith" });
  const edit = image.getByRole("button", { name: "Edit text", exact: true });
  await edit.focus();
  await checkDialogArrows();
  const spinbutton = image.getByRole("spinbutton", { name: "Translation text size" });
  await spinbutton.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(spinbutton).toHaveAttribute("aria-valuenow", "95");
  await edit.click();
  const title = image.locator("h2[contenteditable=true]");
  await title.fill("Test");
  await title.press("End");
  await title.press("ArrowLeft");
  await page.keyboard.insertText("X");
  await expect(title).toHaveText("TesXt");
  await expect(page.locator("body")).not.toHaveAttribute("data-reader-arrow");
  await image.getByRole("button", { name: "Close", exact: true }).click();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/\/bukhari:3$/);
});

test("an edited image retains its preview on reopen and omits a hidden language from text", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/bukhari:1");
  const trigger = page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true });
  await trigger.click();
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Share hadith" });
  await expect(editor).toContainText("Agreed Upon");
  await expect(editor).toContainText("Beginning of Wahi");
  await expectEnglishSpacing(editor);
  await editor.getByRole("button", { name: "Edit text", exact: true }).click();
  await editor.locator("h2[contenteditable=true]").fill("My edited excerpt");
  await editor.getByRole("button", { name: "Remove logo" }).click();
  await expect(editor.locator(".hadith-share-logo img")).toHaveCount(0);
  await editor.getByRole("button", { name: "Done editing" }).click();
  const spinbutton = editor.getByRole("spinbutton", { name: /Arabic/ });
  await spinbutton.focus();
  await page.keyboard.press("Home");
  await editor.getByLabel("More sharing options").click();
  await editor.getByRole("button", { name: "Copy text", exact: true }).click();
  const edited = await page.evaluate(() => navigator.clipboard.readText());
  expect(edited).toContain("My edited excerpt");
  expect(edited).toContain("I heard");
  expect(edited).not.toMatch(/إِنَّمَا/);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(chooser(page)).toContainText("My edited excerpt");
  expect(await copiedFrom(page, "Text")).toBe(edited);
  await chooser(page).getByRole("button", { name: "Close" }).click();
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await trigger.click();
  await expect(chooser(page)).toContainText("The value of deeds");
});

test("history passages omit Image and share the selected numbered item", async ({ page }) => {
  await page.goto("/ibnhisham/1/1");
  const records = page.locator(".chapter-stream .hadith-record");
  for (const number of ["1", "2"]) {
    const record = records.and(page.locator('[id="' + number + '"]'));
    const trigger = record.getByLabel("Share this passage", { exact: true });
    await trigger.click();
    await expect(chooser(page).getByRole("button", { name: "Image", exact: true })).toHaveCount(0);
    expect(new URL(await copiedFrom(page, "Copy link")).pathname).toBe("/ibnhisham:" + number);
    const copied = await copiedFrom(page, "Text");
    expect(copied).toMatch(/hadithunlocked\.com$/);
    expect(copied).not.toMatch(/\n\nibnhisham:[12]\n/);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});

test("a selected Quran range keeps all ayahs and its explicit translation in a post", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const path = "/quran/en-saheeh-intl/quran:2:255-257";
  await page.goto(path);
  const hero = page.locator(".quran-study-hero");
  await expect(hero).toHaveCount(1);
  await expect(hero.locator(".quran-study-ending")).toHaveCount(3);
  await expect(hero.locator(".quran-study-attribution")).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  await hero.getByRole("button", { name: "Share this passage" }).click();
  const dialog = chooser(page);
  await expect(dialog).toContainText(/2:255[-–]257/);
  const text = await copiedFrom(page, "Text");
  expect(text).toMatch(/٢٥٥[\s\S]*٢٥٦[\s\S]*٢٥٧/);
  expect(text).toMatch(/Saheeh Int'l[\s\S]*quran:2:255-257/);
  await dialog.getByRole("button", { name: "Post", exact: true }).click();
  const composer = page.locator("dialog[open]").last();
  const source = composer.locator('a[href*="en-saheeh-intl"]');
  await expect(source).toHaveAttribute("href", /\/quran\/en-saheeh-intl\/quran:2:255-257$/);
  await expect(composer.getByRole("textbox", { name: "Post text" })).toBeVisible();
  const caption = composer.getByRole("textbox", { name: "Post text" });
  await caption.press("ControlOrMeta+a");
  const value = await caption.evaluate(el => {
    const data = new DataTransfer();
    el.dispatchEvent(new ClipboardEvent("copy", {clipboardData:data, bubbles:true, cancelable:true}));
    return data.getData("text/plain");
  });
  expect(value).toMatch(/٢٥٥[\s\S]*٢٥٦[\s\S]*٢٥٧[\s\S]*— Saheeh Int'l$/);
  expect(value).not.toMatch(/[\uE000-\uF8FF]/);
});

test("the Quran range hero exports every selected ayah in one image", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: () => false }));
  await page.goto("/quran/en-saheeh-intl/quran:3:159-160", { waitUntil: "networkidle" });
  const hero = page.locator(".quran-study-hero");
  await hero.getByRole("button", { name: "Share this passage" }).click();
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Share selected ayahs", exact: true });
  await expect(editor.locator(".quran-study-ending")).toHaveText(["۝١٥٩", "۝١٦٠"]);
  await expect(editor.locator('section[lang="en"] sup')).toHaveText(["3:159", "160"]);
  await expectEnglishSpacing(editor);
  await expect(editor.locator(".hadith-share-body article")).toBeInViewport({ ratio: 0.99 });
  await editor.getByRole("button", { name: "Decrease Arabic text size" }).click();
  await expect(editor.getByRole("spinbutton", { name: "Arabic text size" })).toHaveText("95%");
  await expect(editor.getByRole("spinbutton", { name: "English text size" })).toHaveText("100%");
  const ready = page.waitForEvent("download");
  await editor.getByRole("button", { name: "Share image", exact: true }).click();
  const download = await ready;
  expect(download.suggestedFilename()).toContain("3_159-160");
  const png = await readFile((await download.path())!);
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
});

test("clipboard denial and cancelled native sharing leave Print available", async ({ page }) => {
  await page.goto("/bukhari:1");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: () => Promise.reject(new DOMException("Permission denied", "NotAllowedError")),
    } });
    Object.defineProperty(navigator, "share", { configurable: true, value: () =>
      Promise.reject(new DOMException("Cancelled", "AbortError")),
    });
    window.print = () => {
      document.body.dataset.printedWithDialog = String(!!document.querySelector("dialog[open]"));
    };
  });
  await page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true }).click();
  const dialog = chooser(page);
  await dialog.getByRole("button", { name: "More…" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText(/Unable to share|cancelled|denied/i);
  await page.evaluate(() => Object.defineProperty(navigator, "share", { configurable: true, value: undefined }));
  await dialog.getByRole("button", { name: "More…" }).click();
  await expect(dialog.getByRole("status")).toContainText("unavailable");
  await dialog.getByRole("button", { name: "Copy link" }).click();
  await expect(dialog.getByRole("status")).toContainText("Clipboard");
  await dialog.getByRole("button", { name: "Print", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed-with-dialog", "false");
});

test("a local publishing fixture preserves the edited caption across failure and retry", async ({ page }) => {
  const submissions: { markdown: string; kind: string; action: string }[] = [];
  await signedInSession(page, "share-fixture", "share-fixture-token");
  await page.route("**/api/v1/community/me", route => route.fulfill({ json: { author: { publicName: "Share QA" } } }));
  await page.route("**/api/v1/community/posts", route => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers().authorization).toBe("Bearer share-fixture-token");
    submissions.push(route.request().postDataJSON());
    return submissions.length === 1
      ? route.fulfill({ status: 503, json: { error: "Please retry" } })
      : route.fulfill({ json: { post: { status: "pending" } } });
  });
  await page.goto("/bukhari:1");
  await page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true }).click();
  await chooser(page).getByRole("button", { name: "Post", exact: true }).click();
  const composer = page.locator("dialog[open]").last();
  await expect(composer.getByRole("textbox", { name: "Post text" })).toBeVisible();
  const caption = composer.getByRole("textbox", { name: "Post text" });
  await caption.fill("My edited caption");
  const submit = composer.getByRole("button", { name: "Post", exact: true });
  await submit.click();
  await expect(composer.getByRole("status")).toContainText("Please retry");
  await expect.poll(() => caption.evaluate(el => el instanceof HTMLTextAreaElement ? el.value : el.textContent)).toBe("My edited caption");
  await submit.click();
  await expect(composer.getByRole("status")).toContainText("Submitted for review");
  await expect(composer.getByRole("link", { name: "View My Profile" })).toHaveAttribute("href", /\/community\/mine$/);
  expect(submissions).toEqual([submissions[0], submissions[0]]);
  expect(submissions[0]).toMatchObject({ kind: "note", action: "publish" });
  expect(submissions[0].markdown).toMatch(/^My edited caption\n\nhttps?:\/\/[^\s]+\/bukhari:1$/);
});

test("the homepage shares its captured untitled reminder and its image source metadata", async ({ page, request }) => {
  await page.setViewportSize({width:390,height:844});
  // Production homepage capture, 2026-11-28. Replay its selected report locally.
  const result = await request.get("/api/v1/pages/muslim:1757c");
  expect(result.ok()).toBe(true);
  const record = await result.json();
  await page.goto("/books?hadith");
  await page.route("**/api/v1/library-reminder", route => route.fulfill({ json: {
    ...record.item, alias: "muslim", bookName: record.book.shortName_en,
    shortName: record.book.shortName, context: record.context,
    primaryGrades: record.legacyGrades, virtualReferences: record.also,
  } }));
  await page.locator(".unlocked-brand").click();
  const card = page.locator(".reminder-record");
  await card.getByLabel("Share", { exact: true }).click();
  await expect(chooser(page)).toContainText("muslim:1757c");
  expect(new URL(await copiedFrom(page, "Copy link")).pathname).toBe("/muslim:1757c");
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const image = page.getByRole("dialog", { name: "Share hadith" });
  await expect(image).toContainText("If you are unable to hold the property");
  await expect(image).toContainText("Sound");
  await expect(image).toContainText("Jihād and Expeditions");
  await expect(image).toContainText("Muslim");
  await expect(image).toContainText("١٧٥٧ج");
  const preview = image.locator(".hadith-share-body");
  await expect.poll(() => preview.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
  await preview.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect(image.locator(".hadith-share-site")).toBeInViewport();
});

test("Community image upload reuses the PNG when posting needs a retry", async ({ page }) => {
  const uploads: Buffer[] = [];
  const requests: { markdown: string }[] = [];
  await signedInSession(page, "image-fixture", "image-fixture-token");
  await page.route("**/api/v1/community/me", route => route.fulfill({ json: { author: { publicName: "Image QA" } } }));
  await page.route("**/api/v1/community/media", route => {
    expect(route.request().headers()["content-type"]).toBe("image/png");
    uploads.push(route.request().postDataBuffer()!);
    return route.fulfill({ json: { url: "/community/media/share-fixture" } });
  });
  await page.route("**/api/v1/community/posts", route => {
    requests.push(route.request().postDataJSON());
    return requests.length === 1
      ? route.fulfill({ status: 503, json: { error: "Try posting again" } })
      : route.fulfill({ json: { post: { status: "published", url: "/community/share-fixture" } } });
  });
  await page.goto("/bukhari:1");
  await page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true }).click();
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Share hadith" });
  await editor.getByRole("button", { name: "Square image format", exact: true }).click();
  await editor.getByRole("button", { name: "Post image to Community" }).click();
  const composer = page.getByRole("dialog", { name: "Share a Community post" });
  await expect(composer.locator("img[src^='blob:']")).toBeVisible();
  expect(uploads).toHaveLength(0);
  await expect(composer.getByRole("textbox", { name: "Post text" })).toBeVisible();
  await composer.getByRole("textbox", { name: "Post text" }).fill("My image caption");
  const submit = composer.getByRole("button", { name: "Post", exact: true });
  await submit.click();
  await expect(composer.getByRole("status")).toContainText("Try posting again");
  await submit.click();
  await expect(composer.getByRole("link", { name: "View post", exact: true })).toHaveAttribute("href", "/community/share-fixture");
  expect(uploads).toHaveLength(1);
  expect(uploads[0].subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  expect(uploads[0].readUInt32BE(16)).toBe(1080);
  expect(uploads[0].readUInt32BE(20)).toBe(1080);
  expect(requests).toEqual([requests[0], requests[0]]);
  expect(requests[0].markdown).toMatch(/^My image caption\n\n!\[Shared image\]\(\/community\/media\/share-fixture\)\n\nhttps?:\/\/[^\s]+\/bukhari:1$/);
});

test("a single ayah and its full Quran passage have separate destinations", async ({ page }) => {
  await page.goto("/quran/en-saheeh-intl/quran:2:255");
  const single = page.getByRole("button", { name: "Share selected ayah", exact: true }).first();
  await single.click();
  expect(new URL(await copiedFrom(page, "Copy link")).pathname).toBe("/quran:2:255");
  await chooser(page).getByRole("button", { name: "Close" }).click();
  const toolbar = page.locator(".quran-study-passage footer .reading-action-bar").first();
  const passage = toolbar.getByRole("button").last();
  await expect(passage).toHaveAccessibleName("Share this Quran passage");
  const iconSize = await toolbar.locator(".bi").first().evaluate(icon => getComputedStyle(icon).fontSize);
  await expect(passage.locator(".bi")).toHaveCSS("font-size", iconSize);
  await passage.click();
  await expect(chooser(page)).toContainText(/2:254[-–]260/);
  expect(new URL(await copiedFrom(page, "Copy link")).pathname).toBe("/quran:2:254-260");
  await expect(chooser(page).getByRole("button", { name: "Image", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(passage).toBeFocused();
});

test("a Tafsir item shares its commentary link and opens an empty post with a preview", async ({ page }) => {
  const path = "/quran/tafsir/jalalayn/quran:2:255";
  await page.goto(path);
  await page.getByRole("button", { name: "Share this item", exact: true }).first().click();
  const dialog = chooser(page);
  await expect(dialog).toContainText(/Jal.layn/i);
  expect(new URL(await copiedFrom(page, "Copy link")).pathname).toBe(path);
  await expect(dialog.getByRole("button", { name: "Image", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Post", exact: true }).click();
  const composer = page.locator("dialog[open]").last();
  await expect(composer.getByRole("textbox", { name: "Post text" })).toBeVisible();
  const caption = composer.getByRole("textbox", { name: "Post text" });
  expect(await caption.evaluate(el => el instanceof HTMLTextAreaElement ? el.value : el.textContent?.trim())).toBe("");
  await expect(composer.locator('a[href*="jalalayn"]')).toHaveAttribute("href", /\/quran\/tafsir\/jalalayn\/quran:2:255$/);
});

test("an image translator change affects the exported card while Post uses the reader edition", async ({ page }) => {
  await page.goto("/quran/en-saheeh-intl/quran:2:255");
  const trigger = page.getByRole("button", { name: "Share selected ayah", exact: true }).first();
  await trigger.click();
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const image = page.getByRole("dialog", { name: "Share selected ayah" });
  await image.getByRole("button", { name: "Edit text" }).click();
  await expect(image.locator(".hadith-share-site")).toHaveText("quran.islamunlocked.com");
  await expect(image.locator(".hadith-share-logo img")).toHaveAttribute("src", "/static/img/quran-logo2.svg");
  const editions = image.getByRole("combobox", { name: "Share image translator" });
  await expect(editions).toHaveValue("en-saheeh-intl");
  await editions.selectOption({ label: "Bridges" });
  await expect(image.locator("article")).toContainText("— Bridges");
  await image.getByRole("button", { name: "Copy text", exact: true }).click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("— Bridges");
  expect(text).not.toMatch(/\[\^\d+\]/);
  const spinbutton = image.getByRole("spinbutton", { name: /English/ });
  await spinbutton.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(spinbutton).toHaveAttribute("aria-valuenow", "95");
  const toggle = image.getByRole("switch", { name: "English" });
  await toggle.click();
  await expect(spinbutton).toHaveAttribute("aria-valuenow", "0");
  await toggle.click();
  await expect(spinbutton).toHaveAttribute("aria-valuenow", "95");
  await image.getByRole("button", { name: "Close", exact: true }).click();
  await trigger.click();
  await chooser(page).getByRole("button", { name: "Post", exact: true }).click();
  const composer = page.locator("dialog[open]").last();
  await expect(composer.locator(".share-source-preview")).toHaveAttribute("href", /\/quran\/en-saheeh-intl\/quran:2:255$/);
  await expect(composer.getByRole("textbox").first()).toContainText("— Saheeh Int'l");
});

test("hadith cards and image shares only load Arabic and English", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", req => { if (req.url().includes("/content-translations/")) requests.push(req.url()); });
  await page.addInitScript(() => sessionStorage.setItem("hadithdb_content_language", "fr"));
  await page.goto("/bukhari:1");
  await page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true }).click();
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const image = page.getByRole("dialog", { name: "Share hadith" });
  await expect(image).toBeVisible();
  await expect(image.getByTitle("Share languages")).toHaveCount(0);
  await image.getByRole("button", { name: "Copy text", exact: true }).click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/إِنَّمَا/);
  expect(text).toContain("I heard");
  expect(requests).toEqual([]);
});

test("Tafsir Share prints the selected section with its ayat, commentary and footnotes", async ({page}) => {
  await page.goto("/quran/tafsir/jalalayn/quran:2:255");
  await page.getByRole("button", {name:"Share this item",exact:true}).first().click();
  const text = await copiedFrom(page,"Text");
  expect(text).toMatch(/[\u0600-\u06ff]/);
  expect(text).toMatch(/Allah|God/i);
  await chooser(page).getByRole("button",{name:"Print",exact:true}).click();
  const range = page.getByRole("dialog",{name:"Print book"});
  await expect(range.getByLabel("Start").locator("option:checked")).toHaveText(/^23\./);
  await expect(range.getByLabel("End").locator("option:checked")).toHaveText(/^23\./);
  await page.route("**/api/v1/reader/quran/tafsir/jalalayn/print/2/254/260?*",async route => {
    const response = await route.fetch();
    const data = await response.json();
    expect(data.items.map((r:{ayahFrom:number})=>r.ayahFrom)).toEqual([254,255,256,257,258,259,260]);
    data.items[0].text_en += " [^1]";
    data.items[0].footnotes_en = "[^1]: A print fixture footnote.";
    await route.fulfill({response,json:data});
  });
  await page.evaluate(()=>{window.print = () => {
    const root = document.querySelector(".book-printout")!;
    document.body.dataset.printedVerses = Array.from(root.querySelectorAll("h3 bdi"),v=>v.textContent).join(",");
    document.body.dataset.hasPrintFootnote = String(root.querySelector(".footnotes")?.textContent?.includes("A print fixture footnote."));
    window.dispatchEvent(new Event("afterprint"));
  };});
  await range.getByRole("button",{name:"Print range"}).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed-verses","2:254,2:255,2:256,2:257,2:258,2:259,2:260");
  await expect(page.locator("body")).toHaveAttribute("data-has-print-footnote","true");
});

test("reverse Tafsir chapters print in book order", async ({page}) => {
  await page.goto("/quran/tafsir/easy-tajwid/quran:114:1");
  await page.getByRole("button",{name:"Share this item",exact:true}).first().click();
  await chooser(page).getByRole("button",{name:"Print",exact:true}).click();
  const range = page.getByRole("dialog",{name:"Print book"});
  await range.getByLabel("Range").selectOption("chapters");
  await expect(range.getByLabel("Start").locator("option:checked")).toHaveText(/^114\./);
  await expect(range.getByLabel("End").locator("option").nth(1)).toHaveText(/^113\./);
  await range.getByLabel("End").selectOption("1");
  await page.evaluate(()=>{window.print=()=>{
    document.body.dataset.printedChapters = Array.from(document.querySelectorAll(".book-printout h3 bdi"),v=>v.textContent?.split(":")[0]).filter((n,i,a)=>n !== a[i-1]).join(",");
    window.dispatchEvent(new Event("afterprint"));
  };});
  await range.getByRole("button",{name:"Print range"}).click();
  await expect(page.locator("body")).toHaveAttribute("data-printed-chapters","114,113");
});

test("Share in a Mushaf word dialog prints the active leaf and returns to the word", async ({page}) => {
  await page.goto("/quran/page/42");
  const leaf = page.locator("article.mushaf").first();
  const word = leaf.getByRole("button",{name:/Select word in Quran/}).first();
  await word.click();
  await page.getByRole("button",{name:"Word details"}).click();
  await page.getByRole("dialog").getByRole("button",{name:"Share selected ayah"}).click();
  await page.evaluate(()=>{window.print=()=>{
    const root=document.querySelector(".book-printout");
    document.body.dataset.printLeaf = root?.querySelector("h1")?.textContent || "";
    document.body.dataset.printWords = String(root?.querySelectorAll(".quran-practice-word").length);
    document.body.dataset.printOverlays = String(root?.querySelectorAll("dialog").length);
  };});
  await chooser(page).getByRole("button",{name:"Print",exact:true}).click();
  await expect(page.locator("body")).toHaveAttribute("data-print-leaf","Mushaf · Page 42");
  await expect(page.locator("body")).toHaveAttribute("data-print-words",String(await leaf.locator(".quran-practice-word").count()));
  await expect(page.locator("body")).toHaveAttribute("data-print-overlays","0");
  await expect(page.getByRole("button",{name:"Share selected ayah"})).toBeFocused();
});

test("the post editor stays usable while optional source and author details load", async ({ page }) => {
  await signedInSession(page, "slow-preview", "local-fixture");
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  // Delay both enrichments, then verify their arrival preserves the reader's draft.
  await page.route("**/api/v1/community/link-preview?*", async route => {
    await pending;
    await route.fulfill({ json: { title: "Enriched source title" } });
  });
  await page.route("**/api/v1/community/me", async route => {
    await pending;
    await route.fulfill({ json: { author: { publicName: "Fixture reader" } } });
  });
  await page.goto("/bukhari:1");
  await page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true }).click();
  await chooser(page).getByRole("button", { name: "Post", exact: true }).click();
  const composer = page.getByRole("dialog", { name: "Share a Community post" });
  try {
    await expect(composer).toBeVisible();
    await expect(composer.locator(".share-source-preview")).toContainText("The value of deeds");
    await composer.getByRole("textbox", { name: "Post text" }).fill("A draft written while loading");
  } finally { release(); }
  await expect(composer).toContainText("Enriched source title");
  await expect(composer).toContainText("Fixture reader");
  await expect(composer.getByRole("textbox", { name: "Post text" })).toHaveText("A draft written while loading");
});

test("long bilingual reports download in either exact image size with their full text and footer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: () => false }));
  await page.goto("/muslim:1757c");
  await page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true }).click();
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Share hadith" });
  const format = editor.getByRole("button", { name: "Square image format", exact: true });
  await expect(format).toHaveAttribute("aria-pressed", "false");
  await expect(editor.getByRole("button", { name: "Portrait image format" })).toBeVisible();
  const card = editor.locator(".hadith-share-card");
  const original = await card.innerText();
  expect(original).toContain("If you are unable to hold the property");
  for (const [value, height] of [["portrait", 1350], ["square", 1080]] as const) {
    if (value === "square") await format.click();
    await expect(format).toHaveAttribute("aria-pressed", String(value === "square"));
    await expect.poll(() => card.evaluate((element, pixelHeight) => {
      const frame = element.getBoundingClientRect();
      const ratioError = Math.abs(frame.height - frame.width * pixelHeight / 1080);
      const contents = Array.from(element.querySelectorAll(".hadith-share-text,.hadith-share-footer"));
      const fits = contents.length >= 3 && contents.every(child => {
        const bounds = child.getBoundingClientRect();
        return bounds.width > 0 && bounds.height > 0 && bounds.top >= frame.top - 1 &&
          bounds.bottom <= frame.bottom + 1 && bounds.left >= frame.left - 1 && bounds.right <= frame.right + 1;
      });
      return ratioError <= 1 && fits;
    }, height)).toBe(true);
    expect(await card.innerText()).toBe(original);
    const ready = page.waitForEvent("download");
    await editor.getByRole("button", { name: "Share image", exact: true }).click();
    const download = await ready;
    const png = await readFile((await download.path())!);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, height]);
  }
});

test("Quran image copies and native shares keep the latest format, edited body and language settings", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    async function dimensions(blob: Blob) {
      const header = new DataView(await blob.slice(0, 24).arrayBuffer());
      return [header.getUint32(16), header.getUint32(20)].join("x");
    }
    Object.defineProperty(navigator, "canShare", { value: () => true });
    Object.defineProperty(navigator, "share", { value: async (data: ShareData) => {
      document.body.dataset.nativeImage = await dimensions(data.files![0]);
      document.body.dataset.nativeTitle = data.title;
    } });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      write: async (items: ClipboardItem[]) => {
        document.body.dataset.copiedImage = await dimensions(await items[0].getType("image/png"));
      },
      writeText: async (text: string) => { document.body.dataset.sharedText = text; },
    } });
  });
  await page.goto("/quran/en-saheeh-intl/quran:2:255");
  const trigger = page.getByRole("button", { name: "Share selected ayah", exact: true }).first();
  await trigger.click();
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Share selected ayah" });
  await editor.getByRole("button", { name: "Edit text" }).click();
  await editor.getByRole("textbox", {name:"Translation text"}).fill("My excerpt");
  await editor.getByRole("button", { name: "Done editing" }).click();
  const spinbutton = editor.getByRole("spinbutton", { name: /Arabic/ });
  await spinbutton.focus();
  await page.keyboard.press("Home");
  const format = editor.getByRole("button", { name: "Square image format", exact: true });
  await format.focus();
  await format.press("Space");
  await expect(format).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("button", { name: "Copy image", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-copied-image", "1080x1080");
  await editor.getByRole("button", { name: "Portrait image format" }).press("Enter");
  await expect(format).toHaveAttribute("aria-pressed", "false");
  await editor.getByRole("button", { name: "Share image", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-native-image", "1080x1350");
  await expect(page.locator("body")).toHaveAttribute("data-native-title", "quran:2:255");
  await expect(spinbutton).toHaveAttribute("aria-valuenow", "0");
  await expect(editor.locator('section[lang="ar"]')).toBeHidden();
  await editor.getByRole("button", { name: "Copy text", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared-text", /My excerpt[\s\S]*— Saheeh Int'l[\s\S]*quran:2:255/);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await trigger.click();
  await chooser(page).getByRole("button", { name: "Copy link", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-shared-text", /\/quran:2:255$/);
});

test("inline share Markdown keeps nested formatting in the editor, copied text and image", async ({ page }, testInfo) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: () => false }));
  await page.goto("/quran/en-saheeh-intl/quran:62:10");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.getByRole("button", { name: "Share selected ayah", exact: true }).first().click();
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Share selected ayah" });
  await dialog.getByRole("button", { name: "Edit text" }).click();
  const field = dialog.getByRole("textbox", { name: "Translation text" });
  await field.fill("^62:10^ Seek **==the bounty of Allah==**. H~2~O.\n\n- First\n- Second");
  await field.press("End");
  await expect(field.locator("sup")).toHaveText("62:10");
  await expect(field.locator("sub")).toHaveText("2");
  await expect(field.locator("strong mark")).toHaveText("the bounty of Allah");
  await expect(dialog.locator(".cm-gutters")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Copy text", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("62:10 Seek the bounty of Allah.");
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Share image", exact: true }).click();
  await (await download).saveAs(testInfo.outputPath("markdown.png"));
  await dialog.getByRole("button", { name: "Done editing" }).click();
  const preview = dialog.locator("section[lang=en] .hadith-share-text");
  await expect(preview.locator("strong mark")).toHaveText("the bounty of Allah");
  await expect(preview.locator("sub")).toHaveText("2");
  await expect(preview.locator("li")).toHaveText(["First", "Second"]);
});

test("late translator options preserve Quran text already edited in either image format", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.goto("/quran/en-saheeh-intl/quran:2:255");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.getByRole("button", { name: "Share selected ayah", exact: true }).first().click();
  await expect(chooser(page)).toBeVisible();
  // The reader has already loaded the edition catalog. Exercise the modal's
  // uncached request so the test controls when that second response arrives.
  await page.evaluate(() => localStorage.setItem("hadithdb_edit_mode", "1"));
  await page.route("**/api/v1/pages/quran/translations?limit=100", async route => {
    await pending;
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), "cache-control": "no-store" } });
  });
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Share selected ayah" });
  await editor.getByRole("button", { name: "Edit text" }).click();
  const translator = editor.getByRole("combobox", { name: "Share image translator" });
  try {
    await expect(translator).toHaveCount(0);
    await editor.getByRole("textbox", {name:"Translation text"}).fill("Edited before translator choices arrived");
    await editor.getByRole("button", { name: "Square image format", exact: true }).click();
  } finally { release(); }
  await expect(translator).toHaveValue("en-saheeh-intl");
  await editor.getByRole("button", { name: "Done editing" }).click();
  await expect(editor.locator('section[lang="en"] .hadith-share-text')).toHaveText("Edited before translator choices arrived");
  await editor.getByRole("button", { name: "Portrait image format", exact: true }).click();
  await editor.getByRole("button", { name: "Copy text", exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/Edited before translator choices arrived[\s\S]*— Saheeh Int'l/);
});

for (const [field, font, ending] of [
  ["body", "Hafs", "۝١٥٩"],
  ["body_indopak", "QuranIndoPak", "۝١٥٩"],
  ["body_warsh", "QuranWarsh", "١٥٩"],
]) {
  test(`Quran image shapes 3:159 once in ${font}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(script => {
      localStorage.setItem("unlocked-script", script);
      Object.defineProperty(navigator, "canShare", { value: () => false });
    }, field);
    await page.goto("/quran/en-saheeh-intl/quran:3:159?preview=1");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Share selected ayah", exact: true }).first().click();
    await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Share selected ayah" });
    const arabic = editor.locator('.hadith-share-section[lang="ar"] .hadith-share-text');
    const marker = arabic.locator(".quran-study-ending");
    await expect(marker).toHaveText(ending);
    expect((await arabic.textContent())?.match(/[٠-٩]+/gu)).toEqual(["١٥٩"]);
    await expect(marker).toHaveCSS("font-family", new RegExp("^" + font));
    await page.evaluate(() => document.fonts.ready);
    await marker.screenshot({path: testInfo.outputPath("marker.png")});
    const download = page.waitForEvent("download");
    await editor.getByRole("button", { name: "Share image", exact: true }).click();
    await (await download).saveAs(testInfo.outputPath("card.png"));
  });
}

test("compact image controls keep manual sizes independent until Fit text", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/bukhari:13");
  await page.locator(".hadith-source-record").getByRole("button", { name: "Share", exact: true }).click();
  await chooser(page).getByRole("button", { name: "Image", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Share hadith" });
  const card = editor.locator(".hadith-share-body article");
  const arabic = editor.getByRole("spinbutton", { name: "Arabic text size" });
  const translation = editor.getByRole("spinbutton", { name: "Translation text size" });
  const copy = editor.getByRole("button", { name: "Copy image" });
  const decrease = editor.getByRole("button", { name: "Decrease Arabic text size" });
  await expect(card).toBeInViewport({ ratio: 0.99 });
  await expect(copy).toBeInViewport();
  await page.evaluate(() => document.fonts.ready);
  const english = card.locator('section[lang="en"] .hadith-share-text');
  const size = await english.evaluate(node => getComputedStyle(node).fontSize);
  await decrease.click();
  await expect(arabic).toHaveText("95%");
  await expect(translation).toHaveText("100%");
  await expect(english).toHaveCSS("font-size", size);
  const box = (await decrease.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await decrease.hover();
  await page.mouse.down();
  try {
    await expect.poll(async () => Number(await arabic.getAttribute("aria-valuenow"))).toBeLessThan(90);
  } finally {
    await page.mouse.up();
  }
  await arabic.press("End");
  await translation.press("End");
  await expect(copy).toBeDisabled();
  await expect(editor.getByRole("status")).toContainText("Fit text");
  await editor.getByRole("button", { name: "Fit text" }).click();
  await expect(copy).toBeEnabled();
  await expect(arabic).toHaveText("130%");
  await expect(translation).toHaveText("130%");
  await page.setViewportSize({ width: 1280, height: 768 });
  await expect(editor.getByRole("button", { name: "Post image to Community" })).toBeVisible();
  await expect(editor.getByLabel("More sharing options")).toBeHidden();
  await expect(card).toBeInViewport({ ratio: 0.99 });
});
