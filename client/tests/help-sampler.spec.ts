import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { mockGoogle } from "./mock-google";
import { studySampler } from "../src/features/help/study-sampler";

const path = "/help/notebook/sampler";
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
});

test("the public demo and its examples are discoverable before hydration", async ({request}) => {
  for (const guide of ["/help", "/help/notebook", "/help/markdown"]) {
    const html = await (await request.get(guide)).text();
    expect(html).toContain('href="' + path + '"');
  }
  const html = await (await request.get(path)).text();
  const title = "Take Notes on the Quran and Hadith | Hadith Unlocked";
  expect(html).toContain(title + "</title>");
  expect(html).toContain('property="og:title" content="' + title + '"');
  for (const field of ['name="description"', 'property="og:description"']) {
    expect(html).toContain(field + ' content="Take Quran and Hadith notes on Hadith Unlocked.');
  }
  expect(html).toContain("What did you learn today?");
  expect(html).toContain("Halaqah notes");
  expect(html).toContain("Friday khutbah outline");
  expect(html).toContain("Personal study journal");
  expect(html).toContain("Scholarly research notes");
  expect(html).toContain("Place Arabic beside English");
  expect(html).toContain("Lord of all worlds");
  expect(html).toContain("Second printing.");
  expect(html).not.toContain("noindex");
});

test("guests can experiment, preview, download and reset without saving a note", async ({page}) => {
  const writes: string[] = [];
  page.on("request", req => {
    if (/\/api\/.*\/(study\/notes|notebook\/drive)/.test(req.url())) writes.push(req.url());
  });
  await page.goto(path);
  const demo = page.locator(".sampler"), editor = demo.locator(".cm-content");
  const button = (name: string) => demo.getByRole("button", {name,exact:true});
  await expect(editor).toBeVisible();
  await button("/table").click();
  await demo.locator(".slash-cells button").first().click();
  await button("Preview").click();
  await expect(demo.locator(".notebook-note-preview table").first()).toBeInViewport();
  await button("Edit").click();
  await button("Fullscreen").click();
  await button("/help").click();
  await expect(demo.locator(".slash-help")).toBeVisible();
  await page.keyboard.press("Escape");
  await button("Exit fullscreen").click();
  const download = async () => {
    const pending = page.waitForEvent("download");
    await button("Download Markdown").click();
    return readFile(await (await pending).path(), "utf8");
  };
  expect(await download()).not.toEqual(studySampler);
  page.once("dialog", dialog => dialog.accept());
  await button("Reset sampler").click();
  expect(await download()).toEqual(studySampler);
  await editor.click();
  await page.keyboard.type("temporary example");
  await page.reload();
  await expect(editor).toBeVisible();
  expect(await download()).toEqual(studySampler);
  expect(writes).toEqual([]);
});

for (const width of [390,1280]) test("sampler topic navigation in Edit and Preview at " + width, async ({page}) => {
  await page.setViewportSize({width,height:850});
  await page.goto(path);
  await expect(page.locator(".sampler .cm-content")).toBeVisible();
  if (width < 992) await page.locator(".help-navigation summary").click();
  const title = "Compare entries in a table";
  await page.locator(width < 992 ? ".help-navigation" : ".help-rail").getByRole("link", {name:title,exact:true}).click();
  await expect(page.locator(".cm-line").filter({hasText:title}).first()).toBeInViewport();
  await page.locator(".sampler-tools").getByText("Preview").click();
  await expect(page.locator(".notebook-note-preview").getByText(title,{exact:true}).last()).toBeInViewport();
  await page.getByRole("button", {name:"/table",exact:true}).click();
  await expect(page.locator(".slash-cells")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.locator(".sampler-tools").getByText("Preview").click();
  const heading = page.locator(".notebook-note-preview [data-note-heading-level]").filter({hasText:title});
  await expect(heading.locator("xpath=following-sibling::*[1]")).toContainText("Column");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [390, 1280]) test("both sampler invitations preserve the practice note at " + width, async ({page}) => {
  await mockGoogle(page, "unavailable");
  const user = {uid:"sampler-reader",name:"Test Reader"};
  await page.route("**/api/v1/login/google", route => route.fulfill({json:{user,userId:user.uid,token:"fixture"}}));
  await page.route("**/api/v1/login/persistent", route => route.fulfill({json:{token:"fixture"}}));
  await page.setViewportSize({width,height:850});
  await page.goto(path);
  const invites = page.locator(".sampler-invite");
  const buttons = invites.getByRole("button", {name:"Sign in and start taking notes"});
  await expect(buttons).toHaveCount(2);
  const editor = page.locator(".sampler .cm-content");
  await editor.fill("My practice note");
  await buttons.first().click();
  const dialog = page.getByRole("dialog", {name:"Sign in with Google"});
  await expect(dialog).toBeVisible();
  await dialog.press("Escape");
  await expect(dialog).toHaveCount(0);
  await buttons.last().click();
  await dialog.getByRole("button", {name:"Continue with Google"}).click();
  const links = invites.getByRole("link", {name:"Open My Notebook"});
  await expect(links).toHaveCount(2);
  for (const link of await links.all()) await expect(link).toHaveAttribute("href", "/notebook");
  await expect(page.getByText("Or try the sampler below as a guest.")).toHaveCount(0);
  await expect(editor).toContainText("My practice note");
  expect(new URL(page.url()).pathname).toBe(path);
});
