import { expect, test, type Page } from "@playwright/test";

const app = "/notebook/app";
const editor = (page: Page) => page.getByRole("textbox", {name: "Live Markdown note"});
const title = (page: Page) => page.getByRole("textbox", {name: "Title", exact:true});
const button = (page: Page, name: string) => page.getByRole("button", {name, exact:true});

async function mockAccount(page: Page) {
  await page.evaluate(() => localStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture", token:"fixture"})));
  const note = {source_key:"general:fixture", title:"Member", markdown:"From Drive", source_title:"General note", version:1};
  await page.route("**/api/v1/login/session", route => route.fulfill({json:{user:{uid:"fixture"}}}));
  await page.route("**/api/v1/notebook/cards", route => route.fulfill({json:{keys:[note.source_key],notes:[note]}}));
  await page.route("**/api/v1/study/notes**", route => route.fulfill({json:{note}}));
}

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("Notebook has its own install identity on both readers, while normal pages keep the site frame", async ({page, request}) => {
  for (const prefix of ["", "/quran"]) {
    const base = prefix + "/notebook";
    await page.goto(base);
    await expect(page.locator(".unlocked-mast")).toBeVisible();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", base + "/manifest.webmanifest");
    const response = await request.get(base + "/manifest.webmanifest");
    expect(response.headers()["content-type"]).toContain("application/manifest+json");
    const manifest = await response.json();
    expect(manifest).toMatchObject({name:"Notebook", id:prefix + app, scope:base, start_url:prefix + app, display:"standalone"});
    for (const icon of manifest.icons) {
      const image = await request.get(icon.src);
      expect(image.headers()["content-type"]).toContain("image/png");
      const bytes = await image.body();
      expect(bytes.readUInt32BE(16) + "x" + bytes.readUInt32BE(20)).toBe(icon.sizes);
    }
    await page.goto(manifest.start_url);
    await expect(editor(page)).toBeVisible();
    await expect(page.locator(".unlocked-mast, .site-footer, .notebook-window-controls, #below-content-ad")).toHaveCount(0);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", base + "/manifest.webmanifest");
    await expect(page).toHaveURL(new RegExp(prefix + app + "$"));
  }
  await page.goto("/help/notebook");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
});

test("switch, search, browse by tag and reopen the last saved note", async ({page}) => {
  await page.goto(app);
  await page.locator(".notebook-workspace").getByRole("button", {name:"New note", exact:true}).click();
  await title(page).fill("Journal");
  await editor(page).fill("# First heading\n\nصَبْرٌ #study");
  await expect(page.locator(".notebook-heading-rail")).toContainText("First heading");
  await page.locator(".notebook-workspace").getByRole("button", {name:"New note", exact:true}).click();
  await title(page).fill("Other");
  await editor(page).fill("Separate note");
  await page.locator(".notebook-workspace input[type=search]").fill("صبر");
  await expect(page.locator(".notebook-rail-item").filter({hasText:"Other"})).toHaveCount(0);
  await button(page, "Journal").click();
  await expect(editor(page)).toContainText("صَبْرٌ");
  await button(page, "All notes").click();
  await page.locator(".notebook-tag-slot .notebook-tag-option").filter({hasText:"study"}).first().click();
  await expect(page.locator(".notebook-tile")).toHaveCount(1);
  await button(page, "Open note: Journal").click();
  await page.reload();
  await expect(title(page)).toHaveValue("Journal");
  await expect(editor(page)).toContainText("صَبْرٌ");
  await expect(page).toHaveURL(/\/notebook\/app$/);
});

test("phone drawers keep the library and editor reachable without the site toolbar", async ({page}) => {
  await page.setViewportSize({width:375,height:760});
  await page.goto(app);
  await button(page, "Recent notes").click();
  await page.locator(".notebook-workspace").getByRole("button", {name:"New note", exact:true}).click();
  await title(page).fill("Mobile");
  await editor(page).fill("# Outline\n\nPhone draft");
  await button(page, "On this note").click();
  await expect(page.locator(".notebook-heading-rail")).toContainText("Outline");
  await button(page, "Close On this note").click();
  await button(page, "Recent notes").click();
  await button(page, "All notes").click();
  await button(page, "Filters").click();
  await expect(page.locator("#notebook-mobile-tags")).toBeVisible();
  await button(page, "Filters").click();
  await button(page, "Open note: Mobile").click();
  await expect(editor(page)).toContainText("Phone draft");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

for (const path of [app, "/quran" + app]) test("offline edits survive restarts at " + path, async ({page, context, request}) => {
  test.skip(!(await (await request.get("/offline")).text()).includes("/_build/assets/"), "Requires a built reader");
  await page.goto(path);
  await page.locator(".notebook-workspace").getByRole("button", {name:"New note", exact:true}).click();
  await title(page).fill("Offline");
  await editor(page).fill("First version");
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  const next = await context.newPage();
  await page.close();
  const response = await next.goto(path);
  expect(response?.fromServiceWorker()).toBe(true);
  await expect(editor(next)).toHaveText("First version");
  await editor(next).fill("Offline changes");
  await expect(next.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  await next.reload();
  await expect(editor(next)).toHaveText("Offline changes");
  await expect(next.locator(".unlocked-mast, .site-footer")).toHaveCount(0);
});

test("a reading opens separately while a wiki link switches notes in place", async ({page}) => {
  await page.goto(app + "?title=Links");
  await editor(page).fill("[Open reading](/help/markdown) and [[Notebook Sampler]]");
  await button(page, "Save note").click();
  const preview = page.locator(".notebook-note-preview");
  const opened = page.waitForEvent("popup");
  await preview.getByRole("link", {name:"Open reading"}).click();
  const reading = await opened;
  await expect(reading).toHaveURL(/\/help\/markdown$/);
  await reading.close();
  await preview.getByRole("link", {name:"Notebook Sampler"}).click();
  await expect(title(page)).toHaveValue("Notebook Sampler");
  await expect(page.locator(".unlocked-mast")).toHaveCount(0);
});

test("member and device sessions resume only their own notes", async ({page}) => {
  await page.goto(app + "?title=Device");
  await editor(page).fill("Private device draft");
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  await mockAccount(page);
  await page.goto(app);
  await button(page, "Member").click();
  await expect(editor(page)).toHaveText("From Drive");
  await expect(button(page, "Device")).toHaveCount(0);
  await page.reload();
  await expect(title(page)).toHaveValue("Member");
  await expect(editor(page)).toHaveText("From Drive");
  await page.route("**/api/v1/login/logout", route => route.fulfill({json:{}}));
  await button(page, "Profile menu").click();
  await button(page, "Sign out").click();
  await expect(title(page)).toHaveValue("Device");
  await expect(editor(page)).toHaveText("Private device draft");
  await expect(button(page, "Member")).toHaveCount(0);
  await expect(page).toHaveURL(/\/notebook\/app$/);
});

test("first launch opens the website draft and a blank new note does not replace it", async ({page}) => {
  await page.goto("/notebook?title=Saved%20in%20the%20reader");
  await editor(page).fill("My existing draft");
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  await page.goto(app);
  await expect(editor(page)).toHaveText("My existing draft");
  await button(page, "New note").click();
  await expect(title(page)).toHaveValue("");
  await page.reload();
  await expect(title(page)).toHaveValue("Saved in the reader");
  await expect(editor(page)).toHaveText("My existing draft");
});

test("launch parameters preserve resume and explicit note links take priority", async ({page}) => {
  await page.goto(app + "?title=First");
  await editor(page).fill("First draft");
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  await page.goto(app + "?utm_source=launcher");
  await expect(editor(page)).toHaveText("First draft");
  await page.goto(app + "?title=Second&utm_source=launcher");
  await expect(title(page)).toHaveValue("Second");
  await expect(editor(page).locator(".cm-placeholder")).toBeVisible();
  await page.goto(app + "?note_source=general%3Amissing");
  await expect(page.getByText("This note could not be found.", {exact:true})).toBeVisible();
  await button(page, "First").click();
  await expect(editor(page)).toHaveText("First draft");
});

test("creating a Community post leaves the source note open in the app", async ({page, context}) => {
  await page.goto(app);
  await mockAccount(page);
  await page.route("**/api/v1/notebook/share**", route => route.fulfill({json:{}}));
  await context.route("**/community/write?source=*", route => route.fulfill({contentType:"text/html", body:"Writer"}));
  await page.goto(app + "?note_source=general%3Afixture");
  await expect(editor(page)).toHaveText("From Drive");
  await button(page, "Share note").click();
  const opened = page.waitForEvent("popup");
  await button(page, "Create a Community post").click();
  const writer = await opened;
  await expect(writer).toHaveURL("/community/write?source=general%3Afixture");
  expect(await writer.evaluate(() => window.opener === null)).toBe(true);
  await writer.close();
  await expect(page).toHaveURL(app);
  await expect(editor(page)).toHaveText("From Drive");
});
