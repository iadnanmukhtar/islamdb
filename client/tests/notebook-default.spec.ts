import { readFile } from "node:fs/promises";
import { notebookSampler } from "../../shared/notebook-sampler";
import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test("the default sampler can be edited, reset and permanently deleted at " + width, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.goto("/notebook");
    const card = page.getByRole("button", {name: "Open note: Notebook Sampler", exact: true});
    await card.click();
    const reset = page.getByRole("button", {name: "Reset sampler to default"});
    if (width < 768) await page.getByLabel("More note actions").click();
    await expect(reset).toHaveText("Reset sampler");
    await expect(reset).toBeInViewport({ratio: 1});
    if (width < 768) await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", {name: "Shape the page"}).first()).toBeVisible();
    const preview = page.getByLabel("Note preview", {exact:true});
    if (await preview.isVisible()) await preview.press("Enter");
    await page.getByLabel("Live Markdown note").fill("My revised reading question.");
    await page.getByLabel("Live Markdown note").press("Control+s");
    await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
    await page.goto("/notebook");
    await expect(card).toContainText("My revised reading question.");
    await card.click();
    await page.getByRole("textbox", {name: "Title", exact: true}).fill("My renamed sampler");
    page.once("dialog", dialog => dialog.dismiss());
    if (width < 768) await page.getByLabel("More note actions").click();
    await reset.click();
    await expect(page.getByLabel("Live Markdown note")).toHaveText("My revised reading question.");
    page.once("dialog", dialog => dialog.accept());
    if (width < 768) await page.getByLabel("More note actions").click();
    await reset.click();
    await expect(page.getByRole("textbox", {name: "Title", exact: true})).toHaveValue(notebookSampler.title);
    await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
    await page.goto("/notebook?note_source=" + encodeURIComponent(notebookSampler.source_key));
    if (width < 768) await page.getByLabel("More note actions").click();
    await expect(reset).toBeInViewport({ratio: 1});
    if (width < 768) await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", {name: "Shape the page"}).first()).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByLabel("More notebook actions").click();
    await page.getByRole("button", {name: "Download Markdown"}).click();
    const path = await (await download).path();
    expect(await readFile(path!, "utf8")).toBe(notebookSampler.markdown);
    page.once("dialog", dialog => dialog.accept());
    await page.getByLabel("More notebook actions").click();
    await page.getByRole("button", {name: "Delete note", exact: true}).click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", {name: "Open note: General note"})).toBeVisible();
    await expect(card).toHaveCount(0);
    await page.goto("/notebook?title=Notebook%20Sampler");
    await expect(page.getByRole("textbox", {name: "Title", exact: true})).toHaveValue(notebookSampler.title);
    await expect(reset).toHaveCount(0);
  });
}

for (const width of [390, 1440]) {
  test("Drive Markdown sampler opens with its own reset and linked title icon at " + width, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      localStorage.setItem("islamdb-session", JSON.stringify({uid: "fixture", token: "fixture"}));
    });
    let note = {
      source_key: "general:650d1ea1-6c01-44b0-8d18-b9faa7174ad0", source_title: "General note",
      source_url: "/notebook", title: "Renamed sampler", markdown: "My edits", version: 1,
      driveFileUrl: "https://drive.google.com/file/d/fixture/view",
    };
    await page.route("**/api/v1/login/session", r => r.fulfill({json: {user: {uid: "fixture"}}}));
    await page.route("**/api/v1/notebook/cards", r => r.fulfill({json: {keys: [note.source_key], notes: [note]}}));
    await page.route("**/api/v1/study/notes**", r => {
      if (r.request().method() === "PUT") note = {...note, ...r.request().postDataJSON(), version: note.version + 1};
      return r.fulfill({json: {note}});
    });
    await page.goto("/notebook?note_source=" + encodeURIComponent(note.source_key));
    const drive = page.getByRole("link", {name: "Open note in Google Drive"});
    await expect(drive).toHaveAttribute("href", note.driveFileUrl);
    await expect(drive).toHaveText("");
    await expect(drive.locator("img")).toBeInViewport({ratio: 1});
    await expect(drive.locator("+ input")).toHaveValue("Renamed sampler");
    const reset = page.getByRole("button", {name: "Reset sampler to default"});
    if (width < 768) await page.getByLabel("More note actions").click();
    await expect(reset).toBeInViewport({ratio: 1});
    page.once("dialog", dialog => dialog.accept());
    await reset.click();
    await expect.poll(() => note.markdown === notebookSampler.markdown).toBe(true);
    expect(note.title).toBe("Notebook Formatting Guide");
    await page.getByRole("button", {name: "Save note", exact: true}).click();
    await expect(drive.locator("+ button")).toHaveText(note.title);
  });
}

test("the starter note previews its formatting examples", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook");
  await page.getByRole("button", {name: "Open note: Notebook Sampler", exact: true}).click();
  await page.getByRole("button", {name: "Save note", exact: true}).click();
  const preview = page.locator(".notebook-note-preview");
  await expect(preview.getByRole("img", {name: "From draft to publication"})).toBeAttached();
  await expect(preview.locator(".community-toc a").first()).toBeAttached();
  await expect(preview.locator("h6").filter({hasText: "A word in context"})).toHaveCount(1);
  await expect(preview.locator("mark strong").first()).toHaveText("compare");
  await expect(preview.locator(".markdown-callout-tip")).toContainText("Keep the caption");
  await expect(preview.locator(".notebook-parallel").first()).toContainText("Phrase");
  await expect(preview.locator("dt").first()).toHaveText("Isnād");
  await expect(preview.locator("th[colspan]")).toHaveText("Printed edition");
  await expect(preview.locator("details summary")).toHaveText("Edition details");
  await expect(preview.getByAltText("Open notebook")).toBeAttached();
});

test("an untitled draft cannot block item:96794 or receive its save", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    localStorage.setItem("islamdb-session", JSON.stringify({uid: "fixture", token: "fixture"}));
  });
  const error = "Enter a title for this note.";
  let synced = "";
  let retry = false;
  const attempts: string[] = [];
  await page.route("**/api/v1/login/session", r => r.fulfill({json: {user: {uid: "fixture"}}}));
  await page.route("**/api/v1/study/notes**", r => {
    const source_key = new URL(r.request().url()).searchParams.get("source");
    if (r.request().method() !== "PUT")
      return r.fulfill({json: {note: {source_key, title: "Original", markdown: "Body", version: "1"}}});
    const note = r.request().postDataJSON();
    attempts.push(note.source_key);
    if (!note.title) return r.fulfill({status: 400, json: {error}});
    if (note.title === "Duplicate")
      return r.fulfill({status: 409, json: {error: "You already have a note with this title."}});
    if (note.title === "Retry" && !retry)
      return r.fulfill({status: 503, json: {error: "Temporarily offline"}});
    synced = note.source_key;
    return r.fulfill({json: {note: {source_key: note.source_key, title: note.title, markdown: note.markdown, version: "2"}}});
  });
  const title = page.getByRole("textbox", {name: "Title", exact: true});
  await page.goto("/notebook?note_source=item:123");
  await title.fill("");
  await expect(page.getByText(error, {exact:false}).first()).toBeVisible();
  await page.goto("/notebook?note_source=item:96794");
  await title.fill("Sa’d ibn Abi Waqqas");
  await expect.poll(() => synced).toBe("item:96794");
  await expect(page.getByText(error, {exact:false})).toHaveCount(0);
  await page.goto("/notebook?note_source=item:123");
  await expect(title).toHaveValue("");
  await title.fill("Duplicate");
  await expect(page.getByText(/already have a note with this title/).first()).toBeVisible();
  await page.goto("/notebook?note_source=item:96794");
  await title.fill("Retry");
  await expect(page.getByText(/Temporarily offline/).first()).toBeVisible();
  attempts.length = 0;
  retry = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("Synced to your notebook.", {exact: true}).first()).toBeVisible();
  expect(attempts).toEqual(["item:123", "item:96794"]);
  await expect(page.getByText(/already have a note with this title/)).toHaveCount(0);
});

test("loading the Markdown editor preserves focus in the note title", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    const observer = new MutationObserver(() => {
      const title = document.querySelector<HTMLInputElement>(".notebook-title-input");
      if (!title) return;
      observer.disconnect();
      title.focus();
    });
    observer.observe(document, {childList: true, subtree: true});
  });
  await page.goto("/notebook?title=Original");
  await expect(page.getByLabel("Live Markdown note")).toBeVisible();
  await expect(page.getByRole("textbox", {name: "Title", exact: true})).toBeFocused();
});
