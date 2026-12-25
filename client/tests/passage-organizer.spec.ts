import { expect, test, type Locator, type Page } from "@playwright/test";

const study = "/quran/en-saheeh-intl/2/1";
const organizer = "Organize passages";
const revision = "initial-outline";
const conflict = "Another editor changed this surah.";

type StudyHeading = {
  id: number;
  level: 2 | 3;
  start: string;
  end: string;
  title: string | null;
  title_en: string | null;
};

async function mockAdmin(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "editor", token: "fixture" }));
    localStorage.setItem("hadithdb_edit_mode", "1");
  });
  await page.route("**/api/v1/**", route => {
    const headers = route.request().headers();
    delete headers.authorization;
    delete headers["x-islamdb-reader-fresh"];
    return route.continue({ headers });
  });
  await page.route("**/api/v1/login/session", r => r.fulfill({ json: { user: { uid: "editor", admin: true } } }));
  await page.route("**/api/v1/account/admin-link", r => r.fulfill({ json: { href: "/admin" } }));
  await page.route("**/api/v1/admin/content/preview/*/*/*", r =>
    r.fulfill({ json: [{ body: "النص", body_en: "Selected ayah[^11]" }] }));
}

async function openEditor(page: Page, menu: string) {
  await page.getByRole("button", { name: menu, exact: true }).first().click();
  await page.getByRole("button", { name: organizer, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: organizer });
  await expect(dialog).toBeVisible();
  const button = (name: string) => dialog.getByRole("button", { name, exact: true });
  return { dialog, entries: dialog.locator(".entry"), button };
}

async function loadOutline(page: Page, surah: number) {
  // Keep real heading identities so each Study menu selects its own row.
  const response = await page.request.get("/api/v1/reader/quran/study-outline/" + surah);
  expect(response.ok()).toBe(true);
  return response.json();
}

function draftHeadings(outline: { headings: StudyHeading[] }) {
  return outline.headings.map(h => ({
    id: String(h.id), level: h.level,
    start: Number(h.start.split(":")[1]), end: Number(h.end.split(":")[1]),
    title: h.title ?? "", title_en: h.title_en ?? "",
  }));
}

async function openOrganizer(page: Page, menu: string, stale = false) {
  await mockAdmin(page);
  const headings = draftHeadings(await loadOutline(page, 2));
  // Give the mocked outline an Arabic title that a list edit must retain.
  headings[2].title ||= "التحذير من الكفر";
  const writes: unknown[] = [];
  const passageCheck = "10000000-0000-4000-8100-000000000000";
  let pending = true;
  await page.route("**/api/v1/admin/content/passage-checks/" + passageCheck, r => {
    const response = r.fulfill({ json: { pending } });
    pending = false;
    return response;
  });
  await page.route("**/api/v1/admin/content/quran-passages/2", route => {
    const request = route.request();
    if (request.method() === "GET")
      return route.fulfill({ json: { revision, headings, first: 1, last: 286 } });
    expect(request.method()).toBe("PATCH");
    writes.push(request.postDataJSON());
    if (stale) return route.fulfill({ status: 409, json: { error: conflict } });
    return route.fulfill({ json: { saved: true, passageCheck, cacheTags: ["quran:surah:2"] } });
  });

  await page.goto(study);
  return { ...await openEditor(page, menu), headings, writes };
}

for (const pending of [false, true]) test("splitting the final passage disconnects " +
  (pending ? "an in-flight request for" : "an appended copy of") + " the next surah", async ({ page }) => {
  await mockAdmin(page);
  const base = "/quran/en-saheeh-intl/";
  const [outline, last] = await Promise.all([loadOutline(page, 113), loadOutline(page, 114)]);
  const release = Promise.withResolvers<void>();
  let reads = 0;
  await page.route("**/api/v1/reader/quran/study-outline/114", async r => {
    reads++;
    if (pending && reads === 1) await release.promise;
    return r.fulfill({ json: last });
  });
  await page.route("**/api/v1/reader/quran/study-outline/113", r => r.fulfill({ json: outline }));
  await page.route("**/api/v1/admin/content/quran-passages/113", r => {
    const request = r.request();
    if (request.method() === "GET")
      return r.fulfill({ json: { revision, headings: draftHeadings(outline), first: 1, last: 5 } });
    expect(request.method()).toBe("PATCH");
    const [first, subsection, next] = request.postDataJSON().changes.headings;
    expect([first.end, subsection.end, next.start, next.end]).toEqual([2, 2, 3, 5]);
    outline.headings = [
      { ...outline.headings[0], end: "113:2", count: 2, title_en: first.title_en },
      { ...outline.headings[1], end: "113:2", count: 2 },
      { ...outline.headings[0], id: 999999, h2: 2, start: "113:3", end: "113:5", count: 3, title_en: next.title_en },
    ];
    last.previousChapter.lastSection = 2;
    return r.fulfill({ json: { saved: true } });
  });
  await page.setViewportSize({ width: 1280, height: 1300 });
  await page.goto(base + "113/1");
  const stream = page.locator("[data-passage-url]");
  const more = () => page.evaluate(() => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" });
    window.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
  });
  await expect(page.getByRole("button", { name: "Heading actions", exact: true }).first()).toBeVisible();
  await page.mouse.wheel(0, 10);
  if (pending) await expect.poll(() => reads).toBe(1);
  else await expect(stream.nth(1)).toHaveAttribute("data-passage-url", base + "114/1");
  await expect.poll(() => page.evaluate(async () => {
    window.scrollTo({top: 0, behavior: "instant"});
    window.dispatchEvent(new Event("scroll"));
    await new Promise(requestAnimationFrame);
    return location.pathname;
  })).toBe(base + "113/1");
  const editor = await openEditor(page, "Heading actions");
  page.once("dialog", prompt => prompt.accept("3"));
  await editor.button("Split").click();
  await editor.dialog.getByLabel("English title").fill("New final passage");
  await editor.button("Save changes").click();
  await expect(stream).toHaveCount(1);
  await expect(stream.first().locator(".quran-study-arabic-verse")).toHaveCount(2);
  await expect(page.getByRole("navigation", { name: "Adjacent passages" }).getByText("Next")).toHaveAttribute("href", base + "113/2");
  if (pending) {
    const response = page.waitForResponse("**/api/v1/pages/quran:114:1-6?*");
    release.resolve();
    await response;
  }
  const previousReads = reads;
  const again = await openEditor(page, "Heading actions");
  await again.dialog.getByLabel("English title").fill("Edited opening");
  await again.button("Save changes").click();
  await expect(stream.first().locator(".quran-study-section-header")).toContainText("Edited opening");
  await expect(stream).toHaveCount(1);
  expect(reads).toBe(previousReads);
  await more();
  await expect(stream.nth(1)).toHaveAttribute("data-passage-url", base + "113/2");
  await expect(stream.nth(1).locator(".quran-study-arabic-verse")).toHaveCount(3);
  await more();
  await expect(stream.nth(2)).toHaveAttribute("data-passage-url", base + "114/1");
});

test("a new opening subsection updates the Study dialog, selection and recitation after save", async ({ page }) => {
  await mockAdmin(page);
  const outline = await loadOutline(page, 2);
  const [first, opening, moved, second, following, closing, ...rest] = outline.headings;
  await page.route("**/api/v1/reader/quran/study-outline/2", r => r.fulfill({ json: outline }));
  await page.route("**/api/v1/admin/content/quran-passages/2", r => {
    if (r.request().method() === "GET")
      return r.fulfill({ json: { revision, headings: draftHeadings(outline), first: 1, last: 286 } });
    expect(r.request().postDataJSON().changes.headings[2].start).toBe(6);
    outline.headings = [
      { ...first, end: "2:5", count: 5 }, opening, { ...second, start: "2:6", count: 15 },
      { ...moved, h2: 2, h3: 1 }, { ...following, h3: 2 }, { ...closing, h3: 3 }, ...rest,
    ];
    return r.fulfill({ json: { saved: true } });
  });
  let requested: URL | undefined;
  await page.route("**/quran-audio/passage?**", r => {
    requested = new URL(r.request().url());
    return r.fulfill({ json: { audio: [] } });
  });
  await page.goto("/quran/en-saheeh-intl/2/2");
  const body = page.locator(".quran-study-passage").first();
  const select = body.getByRole("button", { name: "Select ayat" });
  await select.click();
  const { button, dialog } = await openEditor(page, "Heading actions");
  await dialog.getByLabel("First ayah").fill("6");
  await dialog.getByLabel("First ayah").blur();
  await button("Save changes").click();
  await expect(body.locator(".quran-study-group").first()).toHaveAttribute("data-study-heading", String(moved.id));
  await expect(body.locator(".quran-study-arabic-verse")).toHaveCount(15);
  await body.locator(".quran-study-section-header").getByRole("button", { name: "View translations" }).click();
  await expect(page.getByRole("dialog", { name: "Translations of Quran 2:6" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(select).toHaveAttribute("aria-pressed", "false");
  await body.locator(".quran-study-controls").getByRole("button", { name: "Play subsection" }).click();
  await expect.poll(() => requested?.searchParams.get("from")).toBe("6");
  expect(requested?.searchParams.get("to")).toBe("7");
});

test("signed-out Study readers cannot open the organizer even with edit mode set", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    localStorage.setItem("hadithdb_edit_mode", "1");
  });
  await page.goto(study);
  await expect(page.locator(".quran-study-section-header").first()).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await expect(page.locator(".quran-study-passage .admin-action-toggle")).toHaveCount(0);
  await expect(page.getByRole("button", { name: organizer, includeHidden: true })).toHaveCount(0);
});

test("move 2:6–7 to passage 2 and save bilingual titles and both boundaries together", async ({ page }) => {
  const { dialog, button, entries, headings, writes } = await openOrganizer(page, "Heading actions");
  const [first, opening, moved, second, ...rest] = headings;
  await expect(dialog.getByLabel("English title")).toHaveValue(first.title_en);
  await expect(button("Save changes")).toBeDisabled();
  await entries.nth(2).click();
  await expect(dialog.getByLabel("First ayah")).toHaveValue("6");
  await expect(dialog.getByLabel("Last ayah")).toHaveValue("7");
  await expect(dialog.getByText("Selected ayah", { exact: true })).toBeVisible();
  await expect(dialog.getByText("النص", { exact: true })).toBeVisible();
  const parent = dialog.getByLabel("Parent passage");
  await expect(parent).toHaveValue(first.id);
  await parent.selectOption(second.id);
  await expect(entries.nth(0)).toContainText("2:1–5");
  await expect(entries.nth(2)).toContainText("2:6–20");
  await expect(entries.nth(3)).toContainText("2:6–7");
  const title_en = "The warning";
  const title = "الإنذار";
  await button("Next ayah").click();
  await dialog.getByLabel("English title").fill(title_en);
  await expect(dialog.locator(".preview-head .ref")).toHaveText("2:7");
  await expect(dialog.getByLabel("Arabic title")).toHaveAttribute("dir", "rtl");
  await dialog.getByLabel("Arabic title").fill(title);
  expect(writes).toHaveLength(0);
  await button("Save changes").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Passages saved\. Verifying/)).toBeVisible();
  await expect(page.getByText(/Passages and search index verified/)).toBeVisible({ timeout: 7000 });
  expect(writes).toEqual([{ changes: {
    revision, removed: [],
    headings: [
      { ...first, end: 5 }, opening, { ...second, start: 6 },
      { ...moved, title, title_en }, ...rest,
    ],
  } }]);
});

test("drag subsections, split a range, promote it and undo without writing", async ({page}) => {
  const { dialog, button, entries, headings, writes } = await openOrganizer(page, "Subsection actions");
  await entries.nth(2).dragTo(entries.nth(1), { targetPosition: { x: 25, y: 5 } });
  await expect(entries.nth(1)).toContainText(headings[2].title_en);
  await expect(entries.nth(1)).toContainText("2:1–2");
  await button("Undo").click();
  page.once("dialog", prompt => prompt.accept("4"));
  await button("Split").click();
  await expect(entries.nth(1)).toContainText("2:1–3");
  await expect(entries.nth(2)).toContainText("2:4–5");
  await expect(button("Save changes")).toBeDisabled();
  await dialog.getByLabel("English title").fill("New subsection");
  await expect(button("Save changes")).toBeEnabled();
  await dialog.getByLabel("Level").selectOption("2");
  await expect(entries.nth(2)).toContainText("H2");
  await expect(entries.nth(2)).toContainText("2:4–5");
  await button("Undo").click();
  await expect(entries.nth(2)).toContainText("H3");
  page.once("dialog", prompt => prompt.accept());
  await button("Merge").click();
  await expect(entries.nth(2)).toContainText("2:4–7");
  expect(writes).toHaveLength(0);
});

test("reorder and undo subsections, then keep a boundary edit after a stale save", async ({ page }) => {
  const { dialog, button, entries, headings, writes } = await openOrganizer(page, "Subsection actions", true);
  const [first, opening, next, ...rest] = headings;
  await expect(dialog.getByLabel("English title")).toHaveValue(opening.title_en);
  await button("Move down").click();
  await expect(entries.nth(1)).toContainText(next.title_en);
  await expect(entries.nth(1)).toContainText("2:1–2");
  await expect(entries.nth(2)).toContainText("2:3–7");
  await button("Undo").click();
  await expect(entries.nth(1)).toContainText(opening.title_en);
  await expect(button("Save changes")).toBeDisabled();
  await entries.nth(1).click();
  const last = dialog.getByLabel("Last ayah");
  await last.fill("4");
  await last.blur();
  await expect(entries.nth(2)).toContainText("2:5–7");
  await button("Save changes").click();
  await expect(dialog.getByText(conflict)).toBeVisible();
  await expect(last).toHaveValue("4");
  expect(writes).toEqual([{ changes: {
    revision, removed: [],
    headings: [first, { ...opening, end: 4 }, { ...next, start: 5 }, ...rest],
  } }]);
});

async function expectFits(dialog: Locator) {
  await expect(dialog).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
}

// CodeMirror only renders the visible lines. Exercise its full-document copy
// and paste handlers without reading or changing the system clipboard.
async function listClipboard(editor: Locator, replacement: string | null = null) {
  await editor.press("ControlOrMeta+a");
  return editor.evaluate((element, text) => {
    const clipboardData = new DataTransfer();
    if (text !== null) clipboardData.setData("text/plain", text);
    element.dispatchEvent(new ClipboardEvent(text === null ? "copy" : "paste", {
      bubbles: true, cancelable: true, clipboardData,
    }));
    return clipboardData.getData("text/plain");
  }, replacement);
}

async function openMarkdown({ dialog, button }: Awaited<ReturnType<typeof openEditor>>) {
  await button("Markdown").click();
  await expect(button("Visual")).toBeVisible();
  const editor = dialog.getByRole("textbox", { name: "Surah outline Markdown" });
  await expect(editor).toBeEditable();
  await expect(button("Copy list")).toBeVisible();
  const preview = dialog.locator(".list-preview .entry");
  return { editor, preview, review: button("Review changes") };
}

async function confirmAction(button: Locator, accept: boolean) {
  const dialog = button.page().waitForEvent("dialog").then(async prompt => {
    if (accept) await prompt.accept();
    else await prompt.dismiss();
    expect(prompt.type()).toBe("confirm");
  });
  await Promise.all([dialog, button.click()]);
}

test("separating the invocation hides playback only for 1:0", async ({ page }) => {
  await mockAdmin(page);
  const outline = await loadOutline(page, 1);
  const base = "/quran/en-saheeh-intl/1/";
  const release = Promise.withResolvers<void>();
  await page.route("**/quran-audio/passage?**", async r => {
    await release.promise;
    await r.fulfill({ json: { audio: [] } });
  });
  await page.route("**/api/v1/reader/quran/study-outline/1", r => r.fulfill({ json: outline }));
  await page.route("**/api/v1/admin/content/quran-passages/1", r => {
    if (r.request().method() === "GET")
      return r.fulfill({ json: { revision, headings: draftHeadings(outline), first: 0, last: 7 } });
    const [invocation, opening] = r.request().postDataJSON().changes.headings;
    expect([invocation.start, invocation.end, opening.start, opening.end]).toEqual([0, 0, 1, 7]);
    const [parent] = outline.headings;
    outline.headings = [
      { ...parent, end: "1:0", count: 1, title_en: invocation.title_en },
      { ...parent, id: 999999, h2: 2, start: "1:1", count: 7, title_en: opening.title_en },
    ];
    return r.fulfill({ json: { saved: true } });
  });
  await page.goto(base + "1");
  const passages = page.locator(".quran-study-passage");
  const first = passages.first();
  await expect(first.getByRole("button", { name: "Heading actions", exact: true })).toBeVisible();
  const loading = page.waitForRequest("**/quran-audio/passage?**", { timeout: 5000 });
  await first.getByRole("button", { name: "Play subsection" }).first().click();
  await loading;
  await expect(page.getByRole("button", { name: "Stop Quran audio" })).toBeVisible();
  const draft = await openEditor(page, "Heading actions");
  const { editor, review } = await openMarkdown(draft);
  await listClipboard(editor, "- 0 Invocation\n- 1 Opening");
  await confirmAction(review, true);
  await draft.button("Save changes").click();
  await expect(first.locator(".quran-study-arabic-verse")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Stop Quran audio" })).toHaveCount(0);
  const response = page.waitForResponse("**/quran-audio/passage?**");
  release.resolve();
  await response;
  await expect(page.getByText("Unable to play this recording.")).toHaveCount(0);
  await expect(first.locator(".quran-passage-audio")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Adjacent passages" }).getByText("Next")).toHaveAttribute("href", base + "2");
  await page.mouse.wheel(0, 900);
  await expect(passages.nth(1)).toHaveAttribute("data-passage-url", base + "2");
  await expect(passages.nth(1).getByRole("button", { name: "Play subsection" })).toBeVisible();
});

test("Markdown edits starts and English titles while preserving Arabic and identities through Undo and save", async ({ page }) => {
  const draft = await openOrganizer(page, "Heading actions");
  const { editor, preview, review } = await openMarkdown(draft);
  const [parent, first, second, ...rest] = draft.headings;
  await expect(editor.locator(".cm-line").first()).toHaveCSS("font-weight", "600");
  const width = (selector: string) => draft.dialog.locator(selector).evaluate(el => el.clientWidth);
  expect(await width(".list-panel")).toBeGreaterThan(await width(".list-preview"));
  const source = await listClipboard(editor);
  expect(source.split("\n")).toEqual(draft.headings.map(h =>
    (h.level === 3 ? "  " : "") + "- " + h.start + " " + h.title_en));
  const title_en = "Warning: denial and its consequences";
  const changed = source.replace("  - 6 " + second.title_en, "  - 5 " + title_en);
  await listClipboard(editor, changed);
  await expect(preview.nth(1)).toContainText("2:1–4");
  await expect(preview.nth(2)).toContainText("2:5–7");
  await expect(preview.nth(2)).toContainText(title_en);
  await review.click();
  await expect(editor).toBeHidden();
  await expect(draft.entries.nth(2)).toContainText(title_en);
  await draft.button("Undo").click();
  await expect(draft.entries.nth(2)).toContainText(second.title_en);
  await expect(draft.entries.nth(2)).toContainText("2:6–7");
  await expect(draft.button("Save changes")).toBeDisabled();
  await openMarkdown(draft);
  await listClipboard(editor, changed);
  await review.click();
  expect(draft.writes).toHaveLength(0);
  await draft.button("Save changes").click();
  await expect(page.getByText(/Passages and search index verified/)).toBeVisible({ timeout: 7000 });
  expect(draft.writes).toEqual([{ changes: {
    revision, removed: [],
    headings: [parent, { ...first, end: 4 }, { ...second, title_en, start: 5 }, ...rest],
  } }]);
});

test("Markdown accepts tab-indented starts and jumps from the preview to the right ayah", async ({ page }) => {
  const draft = await openOrganizer(page, "Heading actions");
  const { editor, preview, review } = await openMarkdown(draft);
  const starts = draft.headings.map(h => (h.level === 3 ? "\t" : "") + "- " + h.start);
  await listClipboard(editor, "#\n\n" + starts.join("\n"));
  for (const i of [1, 2]) {
    await preview.nth(i).click();
    await expect(preview.nth(i)).toHaveAttribute("aria-pressed", "true");
    await expect(preview.nth(i)).toContainText(draft.headings[i].title_en);
  }
  await editor.press("Delete");
  await editor.press("5");
  await expect(preview.nth(2)).toContainText("2:5–7");
  await review.click();
  await expect(draft.entries.nth(1)).toContainText("2:1–4");
  await expect(draft.entries.nth(2)).toContainText("2:5–7");
  await expect(draft.button("Save changes")).toBeEnabled();
  expect(draft.writes).toHaveLength(0);
});

test("Markdown continues bullets and changes levels with Tab and Shift+Tab", async ({ page }) => {
  const draft = await openOrganizer(page, "Heading actions");
  const { editor, preview } = await openMarkdown(draft);
  await listClipboard(editor, "- 1 First section\n  - 1 Opening");
  await editor.press("Enter");
  await page.keyboard.insertText("6 Warning");
  await expect(preview.nth(2)).toContainText("H3");
  await expect(preview.nth(1)).toContainText("2:1–5");
  await editor.press("Shift+Tab");
  await expect(preview.nth(2)).toContainText("H2");
  await expect(preview.first()).toContainText("2:1–5");
  await editor.press("Tab");
  await expect(preview.nth(2)).toContainText("H3");
  await expect(preview.first()).toContainText("2:1–286");
  expect(draft.writes).toHaveLength(0);
});

test("Markdown blocks malformed bullets, explicit ranges, invalid nesting and starts outside a section", async ({ page }) => {
  const draft = await openOrganizer(page, "Heading actions");
  const { editor, preview, review } = await openMarkdown(draft);
  const valid = "- 1 First section\n  - 1 Opening\n  - 6 Warning\n- 11 Second section";
  for (const invalid of [
    "1 Missing bullet", "  - 1 Orphan", "- 1–5 Explicit end", "- 1 Opening\n  id: 5",
    valid.replace("- 6", "- 1"), valid.replace("- 6", "- 11"), valid.replace("- 6", "  - 6"),
    valid.replace("- 1 Opening", "- 2 Opening"), valid.replace("- 11", "- 287"),
  ]) {
    await listClipboard(editor, valid);
    await expect(review).toBeEnabled();
    await listClipboard(editor, invalid);
    await expect(review).toBeDisabled();
    await expect(draft.dialog.getByRole("alert")).toContainText(/Line \d+/);
    await expect(preview.nth(2)).toContainText("2:6–10");
  }
  expect(draft.writes).toHaveLength(0);
});

test("Markdown removal requires confirmation and reports exactly the missing subsection on save", async ({ page }) => {
  const draft = await openOrganizer(page, "Heading actions");
  const { editor, review } = await openMarkdown(draft);
  const lines = (await listClipboard(editor)).split("\n");
  lines.splice(2, 1);
  await listClipboard(editor, lines.join("\n"));
  await confirmAction(review, false);
  await expect(editor).toBeVisible();
  await confirmAction(review, true);
  await expect(draft.entries.nth(1)).toContainText("2:1–7");
  expect(draft.writes).toHaveLength(0);
  await draft.button("Save changes").click();
  await expect(draft.dialog).toBeHidden();
  const [parent, first, removed, ...rest] = draft.headings;
  expect(draft.writes).toEqual([{ changes: {
    revision, removed: [removed.id], headings: [parent, { ...first, end: 7 }, ...rest],
  } }]);
});

test("mobile Markdown Cancel preserves prior visual edits and their Undo history", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const draft = await openOrganizer(page, "Heading actions");
  const title = draft.dialog.getByLabel("English title");
  await title.fill("Unsaved visual title");
  const { editor, review } = await openMarkdown(draft);
  await expectFits(draft.dialog);
  const original = await listClipboard(editor);
  expect(original.split("\n")[0]).toBe("- 1 Unsaved visual title");
  await listClipboard(editor, original.replace("Unsaved visual title", "New list title"));
  await expect(review).toBeEnabled();
  await confirmAction(draft.button("Cancel"), false);
  await expect(editor).toBeVisible();
  await confirmAction(draft.button("Cancel"), true);
  await expect(title).toHaveValue("Unsaved visual title");
  await expectFits(draft.dialog);
  await draft.button("Undo").click();
  await expect(title).toHaveValue(draft.headings[0].title_en);
  await expect(draft.button("Save changes")).toBeDisabled();
  expect(draft.writes).toHaveLength(0);
});

test("mobile surah outline returns from a passage edit and discards the draft on Cancel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { dialog, button, entries, headings, writes } = await openOrganizer(page, "Surah actions");
  await expect(entries.first()).toBeVisible();
  await expectFits(dialog);
  await entries.first().click();
  const title = dialog.getByLabel("English title");
  await expect(title).toHaveValue(headings[0].title_en);
  await expectFits(dialog);
  await title.fill("Edited passage");
  await button("Back to outline").click();
  await expect(entries.first()).toContainText("Edited passage");
  await entries.nth(2).click();
  await expect(dialog.getByLabel("Parent passage")).toHaveValue(headings[0].id);
  await expectFits(dialog);
  page.once("dialog", prompt => prompt.accept());
  await button("Cancel").click();
  await expect(dialog).toBeHidden();
  expect(writes).toHaveLength(0);
});
