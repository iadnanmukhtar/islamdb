import { expect, test, type Page } from "@playwright/test";

const app = "/notebook/app";
const editor = (page: Page) => page.getByRole("textbox", {name: "Live Markdown note"});
const title = (page: Page) => page.getByRole("textbox", {name: "Title", exact:true});
const button = (page: Page, name: string) => page.getByRole("button", {name, exact:true});

async function connectDrive(page: Page, connected = true) {
  const context = page.context();
  await context.addInitScript(() => localStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture", token:"fixture"})));
  await context.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"fixture"}}}));
  await context.route("**/api/v1/notebook/cards", r => r.fulfill({json:{keys:[],notes:[]}}));
  await context.route("**/api/v1/notebook/drive", r => r.fulfill({json:{connected,migrated:true}}));
}

async function mockAccount(page: Page) {
  await page.evaluate(() => localStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture", token:"fixture"})));
  const note = {source_key:"general:fixture", title:"Member", markdown:"From Drive", source_title:"General note", version:1};
  await page.route("**/api/v1/login/session", route => route.fulfill({json:{user:{uid:"fixture"}}}));
  await page.route("**/api/v1/notebook/cards", route => route.fulfill({json:{keys:[note.source_key],notes:[note]}}));
  await page.route("**/api/v1/study/notes**", route => route.request().method() === "PUT" ? route.fallback() : route.fulfill({json:{note}}));
}

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const path of ["/", "/quran"]) {
  test("The top menu opens the reader's Notebook in a separate tab at " + path, async ({page}) => {
    await page.setViewportSize({width:390, height:800});
    await page.goto(path);
    const nav = page.locator(".site-primary-nav");
    await expect(nav).toBeHidden();
    await expect(page.locator(".unlocked-mast .bi-sticky")).toBeHidden();
    await page.setViewportSize({width:1200, height:800});
    const launch = nav.getByRole("link", {name:"Notebook", exact:true});
    await expect(launch).toBeInViewport({ratio:1});
    await expect(launch.locator(".bi-sticky")).toBeVisible();
    await expect(nav.getByRole("link")).toHaveText(["Quran","Hadith","Books","Community","Notebook"]);
    const opened = page.waitForEvent("popup");
    await launch.click();
    const notebook = await opened;
    await expect(notebook).toHaveURL(path === "/" ? app : "/quran" + app);
    await expect(editor(notebook)).toBeVisible();
    await expect(page).toHaveURL(path);
  });
}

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
    expect(manifest.related_applications).toEqual([{
      platform:"webapp",url:base + "/manifest.webmanifest",id:new URL(prefix + app,response.url()).href,
    }]);
    expect(manifest.file_handlers).toEqual([{
      action:prefix + app, name:"Markdown document",
      accept:{"text/markdown":[".md"]}, launch_type:"multiple-clients",
    }]);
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

for (const [base, width] of [["/notebook", 1200], ["/quran/notebook", 390]] as const) {
  test("My Notebook highlights the reader's app and installation guide at " + base, async ({page}) => {
    await connectDrive(page);
    const viewport = {width, height:800};
    await page.setViewportSize(viewport);
    await page.goto(base);
    const card = page.locator(".notebook-app-card");
    await expect(card).toBeInViewport({ratio:1});
    await expect(card).toContainText("Write offline in a separate window.");
    const guideOpened = page.waitForEvent("popup");
    await card.getByRole("link", {name:"How to install"}).click();
    const guide = await guideOpened;
    await guide.setViewportSize(viewport);
    await expect(guide).toHaveURL("/help/notebook#install-notebook");
    await expect(guide.locator("#install-notebook")).toBeInViewport();
    await guide.close();

    const appOpened = page.waitForEvent("popup");
    await card.getByRole("link", {name:"Open app"}).click();
    const workspace = await appOpened;
    await workspace.setViewportSize(viewport);
    await expect(workspace).toHaveURL(base + "/app");
    await expect(editor(workspace)).toBeVisible();
    await expect(workspace.locator(".notebook-install-banner")).toBeVisible();
    if (width < 992) await button(workspace, "Recent notes").click();
    await button(workspace, "All notes").click();
    await expect(workspace.getByRole("heading", {name:"All notes"})).toBeVisible();
    await expect(workspace.locator(".notebook-app-card")).toHaveCount(0);
    await expect(workspace.locator(".notebook-install-banner")).toBeVisible();
    await workspace.close();
    await expect(page).toHaveURL(base);
  });
}

const dismissAppCard = (page: Page) => button(page, "Dismiss Notebook app highlight for this session");

test("one dismissal covers the card and banner across a browser session", async ({page, context}) => {
  await connectDrive(page);
  await page.goto("/notebook");
  const workspace = await context.newPage();
  await workspace.goto(app);
  const banner = workspace.locator(".notebook-install-banner");
  await expect(banner).toBeVisible();
  await dismissAppCard(page).press("Enter");
  await expect(banner).toHaveCount(0);
  await workspace.close();
  const cookie = (await context.cookies()).find(c => c.name === "notebook_install_dismissed");
  expect(cookie?.expires).toBe(-1);
  await expect(page.locator(".notebook-app-card")).toHaveCount(0);
  await page.reload();
  await expect(button(page, "New note")).toBeVisible();
  await expect(page.locator(".notebook-app-card")).toHaveCount(0);

  const fresh = await context.newPage();
  await fresh.setViewportSize({width:375,height:760});
  await fresh.goto("/notebook");
  await expect(button(fresh,"New note")).toBeVisible();
  await expect(dismissAppCard(fresh)).toHaveCount(0);
  // Simulate the end of the browser session without clearing the account.
  await context.clearCookies({name:"notebook_install_dismissed"});
  await fresh.reload();
  const close = dismissAppCard(fresh);
  await expect(close).toBeVisible();
  const target = await close.boundingBox();
  const install = await fresh.getByRole("link", {name:"How to install"}).boundingBox();
  expect(target!.y + target!.height).toBeLessThanOrEqual(install!.y);
  await close.click();
  await expect(fresh.locator(".notebook-app-card")).toHaveCount(0);
  await expect(fresh.getByRole("link", {name:"Notebook help"})).toBeVisible();
  await fresh.close();
});

test("the app highlight can still close when cookies are blocked", async ({page}) => {
  await connectDrive(page);
  await page.goto("/quran/notebook");
  await expect(dismissAppCard(page)).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document,"cookie",{set(){ throw new DOMException("Blocked","SecurityError"); }});
  });
  await dismissAppCard(page).click();
  await expect(page.locator(".notebook-app-card")).toHaveCount(0);
  await expect(button(page, "New note")).toBeVisible();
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
  const tags = page.locator("#notebook-mobile-tags");
  await tags.getByRole("button", { name: "Filter by tag" }).click();
  const field = tags.getByRole("searchbox", { name: "Filter by tag" });
  await expect(field).toBeFocused();
  await field.fill("missing");
  await expect(page.getByText("No matching notes.")).toBeVisible();
  await tags.getByRole("button", { name: "Clear tag filter" }).click();
  await expect(field).toBeHidden();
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

async function trackUploads(page: Page, failFirst = false) {
  await page.goto(app);
  await mockAccount(page);
  const uploads: string[] = [];
  await page.context().route("**/api/v1/study/notes", route => {
    const draft = route.request().postDataJSON();
    uploads.push(draft.markdown);
    if (failFirst && uploads.length === 1) return route.fulfill({status:503, json:{error:"Drive unavailable"}});
    return route.fulfill({json:{note:{...draft, version:2}}});
  });
  return uploads;
}

test("a failed account autosave retries without another edit or network event", async ({page}) => {
  const uploads = await trackUploads(page, true);
  await page.goto(app + "?note_source=general%3Afixture");
  await editor(page).fill("Retry while online");
  await expect(page.getByText(/Retrying sync in/).first()).toBeVisible();
  await expect(page.getByText("Synced to your notebook.", {exact:true}).first()).toBeVisible({timeout:10000});
  expect(uploads).toEqual(["Retry while online", "Retry while online"]);
});

for (const alreadyOpen of [false, true]) test("offline changes sync from " +
  (alreadyOpen ? "an already open" : "a newly opened") + " reader page", async ({page, context}) => {
  const uploads = await trackUploads(page);
  await page.goto(app + "?note_source=general%3Afixture");
  await expect(editor(page)).toHaveText("From Drive");
  const reader = await context.newPage();
  await reader.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await reader.route("**/api/v1/login/session", route => route.fulfill({json:{user:{uid:"fixture"}}}));
  if (alreadyOpen) await reader.goto("/about");
  await context.setOffline(true);
  await editor(page).fill("Saved offline");
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  expect(uploads).toEqual([]);
  await page.close();
  await context.setOffline(false);
  if (!alreadyOpen) await reader.goto("/about");
  await expect.poll(() => uploads).toEqual(["Saved offline"]);
  await expect(reader.locator(".notebook-workspace")).toHaveCount(0);
});

test("reconnecting uploads only the latest offline edit and clears the queue", async ({page, context}) => {
  const uploads = await trackUploads(page);
  await page.goto(app + "?note_source=general%3Afixture");
  await expect(editor(page)).toHaveText("From Drive");
  await context.setOffline(true);
  await editor(page).fill("Offline draft");
  await editor(page).fill("Latest offline change");
  await expect(page.locator(".notebook-save-status")).toContainText("Sync will resume when you’re online.");
  await expect(button(page,"Sync now")).toHaveCount(0);
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("Synced to your notebook.", {exact:true}).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("notebook-pending:fixture"))).toBeNull();
  expect(uploads).toEqual(["Latest offline change"]);
});

test("connecting Drive retries pending edits without waiting for the backoff timer", async ({page}) => {
  const uploads = await trackUploads(page, true);
  await page.goto(app + "?note_source=general%3Afixture");
  await editor(page).fill("Drive reconnected");
  await expect(page.getByText(/Retrying sync in/).first()).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new CustomEvent("notebookDriveConnected")));
  await expect.poll(() => uploads.length, {timeout:3000}).toBe(2);
  await expect(page.getByText("Synced to your notebook.", {exact:true}).first()).toBeVisible();
});

test("install prompts require Drive and use the browser install event when available", async ({page}) => {
  await page.goto("/notebook");
  await expect(button(page,"New note")).toBeVisible();
  await expect(page.locator(".notebook-app-card")).toHaveCount(0);
  await connectDrive(page, false);
  await page.goto(app);
  await expect(editor(page)).toBeVisible();
  const banner = page.locator(".notebook-install-banner");
  await expect(banner).toHaveCount(0);
  await connectDrive(page);
  await page.reload();
  await expect(banner).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("beforeinstallprompt", {cancelable:true}),
    {prompt: async () => ({outcome:"accepted"})})));
  await button(page,"Install Notebook").click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(editor(page)).toBeVisible();
  await expect(banner).toHaveCount(0);
});

test("two windows refresh shared edits and recover a previous version separately", async ({page,context}) => {
  await page.goto(app);
  await title(page).fill("Shared draft");
  await editor(page).fill("Original paragraph");
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  const other = await context.newPage();
  await other.goto(app);
  await expect(editor(other)).toContainText("Original paragraph");
  await editor(other).fill("Second paragraph");
  await expect(editor(page)).toContainText("Second paragraph");
  await page.getByLabel("More notebook actions").click();
  await button(page,"Version history").click();
  const panel = page.locator(".notebook-history");
  await panel.getByText("Compare with current").first().click();
  await expect(panel).toContainText("Original paragraph");
  await expect(panel).toContainText("Second paragraph");
  await panel.getByText("Recover as copy").first().click();
  await expect(title(page)).toHaveValue("Shared draft (recovered)");
  await expect(editor(page)).toContainText("Original paragraph");
  await expect(editor(other)).toContainText("Second paragraph");
});

test("focus refreshes a clean note and a Drive conflict keeps both edits", async ({page}) => {
  await connectDrive(page);
  let remote = {source_key:"general:shared", title:"Shared", markdown:"First", version:1};
  await page.route("**/api/v1/notebook/cards", r => r.fulfill({json:{keys:[remote.source_key],notes:[remote]}}));
  await page.route("**/api/v1/study/notes**", r => {
    if (r.request().method() !== "PUT") return r.fulfill({json:{note:remote}});
    const draft = r.request().postDataJSON();
    if (draft.source_key === remote.source_key)
      return r.fulfill({status:409,json:{error:"Note changed elsewhere."}});
    return r.fulfill({json:{note:{...draft,version:1}}});
  });
  await page.goto(app + "?note_source=general%3Ashared");
  await expect(editor(page)).toContainText("First");
  remote = {...remote, version:2, markdown:"From another device"};
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(editor(page)).toContainText("From another device");
  await editor(page).fill("My changes");
  remote = {...remote, version:3, markdown:"Competing changes"};
  await button(page,"Keep both versions").click();
  await expect(title(page)).toHaveValue("Shared (local copy)");
  await expect(editor(page)).toContainText("My changes");
  await page.goto(app + "?note_source=general%3Ashared");
  await expect(editor(page)).toContainText("Competing changes");
});

test("a write arriving before the other window's notification forks the stale input", async ({page}) => {
  await page.goto(app);
  await title(page).fill("Race");
  await editor(page).fill("Before");
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  // Use raw IndexedDB to commit the competing edit without notifying Dexie yet.
  await page.evaluate(() => new Promise<void>((resolve,reject) => {
    const request = indexedDB.open("islamdb");
    request.onsuccess = () => {
      const tx = request.result.transaction("notes","readwrite");
      const notes = tx.objectStore("notes");
      const all = notes.getAll();
      all.onsuccess = () => notes.put({...all.result.find(n => n.title === "Race"),
        edit:crypto.randomUUID(),markdown:"Other window"});
      tx.oncomplete = () => { request.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await editor(page).fill("This window");
  await expect(title(page)).toHaveValue("Race (local copy)");
  await expect(editor(page)).toContainText("This window");
  await page.getByRole("button",{name:"Race",exact:true}).click();
  await expect(editor(page)).toContainText("Other window");
});

test("the banner dismisses per session and stays hidden in standalone mode", async ({page,context}) => {
  await connectDrive(page);
  await page.goto(app);
  const secondNote = await context.newPage();
  await secondNote.goto(app);
  const secondBanner = secondNote.locator(".notebook-note-dialog .notebook-install-banner");
  await expect(secondBanner).toBeVisible();
  await button(page,"Dismiss install banner for this session").click();
  await expect(secondBanner).toHaveCount(0);
  await secondNote.close();
  await page.reload();
  await expect(editor(page)).toBeVisible();
  await expect(page.locator(".notebook-install-banner")).toHaveCount(0);
  const fresh = await context.newPage();
  await fresh.goto("/notebook");
  await expect(button(fresh,"New note")).toBeVisible();
  await expect(dismissAppCard(fresh)).toHaveCount(0);
  await context.clearCookies({name:"notebook_install_dismissed"});
  const installed = await context.newPage();
  await installed.addInitScript(() => Object.defineProperty(navigator,"standalone",{value:true}));
  const drive = installed.waitForResponse("**/api/v1/notebook/drive");
  await installed.goto(app);
  await drive;
  await expect(editor(installed)).toBeVisible();
  await expect(installed.locator(".notebook-install-banner")).toHaveCount(0);
});

test("version history retains the last twenty checkpoints across reloads", async ({page}) => {
  await page.goto(app);
  await title(page).fill("History test");
  for (let i=1; i<=23; i++) await editor(page).fill("x".repeat(i*3));
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  await page.reload();
  await expect(editor(page)).toContainText("x".repeat(69));
  await page.getByLabel("More notebook actions").click();
  await button(page,"Version history").click();
  await expect(page.locator(".notebook-history details")).toHaveCount(20);
  await expect(page.locator(".notebook-history pre").first()).toContainText("x".repeat(66));
});

for (const base of ["/notebook", "/quran/notebook"]) {
  test("site and app share edits, history and deletion at " + base, async ({page,context}) => {
    await page.goto(base + "?title=Across%20windows");
    await editor(page).fill("Written on the site");
    await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
    const workspace = await context.newPage();
    await workspace.goto(base + "/app");
    await expect(title(workspace)).toHaveValue("Across windows");
    await expect(editor(workspace)).toContainText("Written on the site");
    await editor(workspace).fill("Revised in the app");
    await expect(editor(page)).toContainText("Revised in the app");
    await editor(page).fill("Back on the site");
    await expect(editor(workspace)).toContainText("Back on the site");
    await workspace.getByLabel("More notebook actions").click();
    await button(workspace,"Version history").click();
    await expect(workspace.locator(".notebook-history pre").first()).toContainText("Revised in the app");
    await button(workspace,"Close version history").click();
    await page.getByLabel("More notebook actions").click();
    page.once("dialog", dialog => dialog.accept());
    await button(page,"Delete note").click();
    await expect(editor(page)).toHaveCount(0);
    await expect(workspace.getByRole("heading",{name:"All notes"})).toBeVisible();
    await expect(button(workspace,"Open note: Across windows")).toHaveCount(0);
  });
}

test("Recent notes stay readable on hover, keyboard focus and selection", async ({page}) => {
  await page.goto(app);
  await title(page).fill("Sidebar contrast");
  await editor(page).fill("A draft");
  const row = page.locator(".notebook-rail-item").filter({hasText:"Sidebar contrast"});
  const readable = () => expect.poll(() => row.evaluate(el => {
    const ctx = document.createElement("canvas").getContext("2d")!;
    function luminance(color: string) {
      ctx.fillStyle = color;
      ctx.fillRect(0,0,1,1);
      const [r,g,b] = Array.from(ctx.getImageData(0,0,1,1).data, value => {
        const c = value / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126*r + 0.7152*g + 0.0722*b;
    }
    const rail = el.closest(".notebook-note-rail");
    if (!rail) return 0;
    luminance(getComputedStyle(rail).backgroundColor);
    const bg = luminance(getComputedStyle(el).backgroundColor);
    const fg = luminance(getComputedStyle(el).color);
    return (Math.max(bg,fg)+0.05)/(Math.min(bg,fg)+0.05);
  })).toBeGreaterThanOrEqual(4.5);
  await expect(row).toHaveAttribute("aria-current","page");
  await readable();
  await button(page,"New note").click();
  await row.hover();
  await readable();
  await page.mouse.move(0,0);
  await row.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(row).toBeFocused();
  await readable();
});

async function driveSetup(page: Page, state = {configured:true, connected:false, migrated:false, needsDriveAccess:false}) {
  await connectDrive(page);
  await page.route("**/api/v1/notebook/drive", r => r.fulfill({json:state}));
  return state;
}

test("Drive wizard can be dismissed and reopened without losing the draft", async ({page}) => {
  const state = await driveSetup(page);
  await page.route("https://accounts.google.com/**", r => r.abort());
  await page.route("**/api/v1/study/notes**", r => r.fulfill({status:503,json:{error:"Offline"}}));
  await page.goto(app);
  const wizard = page.locator(".notebook-drive-wizard");
  await button(page,"Connect Google Drive").click();
  await expect(wizard).toBeVisible();
  await expect(wizard.locator("li")).toHaveCount(3);
  await button(page,"Not now").click();
  await editor(page).fill("My retained draft");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(wizard).toHaveCount(0);
  await button(page,"Connect Google Drive").click();
  await expect(wizard).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(editor(page)).toContainText("My retained draft");
  await page.evaluate(() => {
    const w = window as any;
    w.google = {accounts:{oauth2:{initCodeClient:(config:any) => ({
      requestCode:() => { w.oauth = config; },
    })}}};
  });
  await button(page,"Connect Google Drive").click();
  await wizard.getByRole("button",{name:"Connect Google Drive"}).click();
  await expect(wizard.locator('[aria-current="step"]')).toContainText("Allow access");
  await page.evaluate(() => (window as any).oauth.error_callback());
  await expect(wizard.getByRole("status")).toContainText("cancelled or blocked");
  await page.route("**/api/v1/notebook/drive/connect", r => {
    state.connected = true;
    return r.fulfill({json:state});
  });
  let finish!: () => void;
  const migration = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/api/v1/notebook/drive/migrate", async r => {
    await migration;
    state.migrated = true;
    await r.fulfill({json:{done:true}});
  });
  await wizard.getByRole("button",{name:"Connect Google Drive"}).click();
  await page.evaluate(() => { void (window as any).oauth.callback({code:"fixture"}); });
  await expect(wizard.locator('[aria-current="step"]')).toContainText("Copy and verify");
  finish();
  await expect(wizard).toHaveCount(0);
  await expect(page.locator(".notebook-install-banner")).toBeVisible();
  await expect(editor(page)).toContainText("My retained draft");
});

test("the site automatically opens Drive setup on My Notebook and in the editor", async ({page}) => {
  await driveSetup(page);
  const wizard = page.locator(".notebook-drive-wizard");
  await page.goto("/notebook");
  await expect(wizard).toBeVisible();
  await button(page,"Not now").click();
  await button(page,"Connect Google Drive").click();
  await expect(wizard).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page,"New note").click();
  await expect(editor(page)).toBeVisible();
  await expect(wizard).toHaveCount(0);
  await page.route("**/api/v1/study/notes?*", r => r.fulfill({json:{notes:[]}}));
  await page.goto("/quran/notebook?title=Draft");
  await expect(wizard).toBeVisible();
  await button(page,"Close Drive setup").click();
  await expect(title(page)).toHaveValue("Draft");
  await page.getByRole("dialog",{name:"Personal note"}).getByRole("button",{name:"Connect Google Drive"}).click();
  await expect(wizard).toBeVisible();
});

test("app setup opens on request in the editor and automatically in All notes", async ({page}) => {
  const state = await driveSetup(page);
  state.connected = state.needsDriveAccess = true;
  const wizard = page.locator(".notebook-drive-wizard");
  await page.goto("/quran/notebook/app");
  await expect(button(page,"Reconnect Google Drive")).toBeVisible();
  await expect(wizard).toHaveCount(0);
  await button(page,"All notes").click();
  await expect(wizard.getByRole("heading")).toHaveText("Reconnect Google Drive");
  await button(page,"Close Drive setup").click();
  state.needsDriveAccess = false;
  await page.reload();
  await button(page,"Finish moving notes").click();
  await expect(wizard.getByRole("heading")).toHaveText("Finish moving notes");
  await expect(wizard.locator('[aria-current="step"]')).toContainText("Copy and verify");
});

test("offline and unavailable Drive status never trigger setup", async ({page,context}) => {
  const state = await driveSetup(page);
  state.configured = false;
  await page.goto(app);
  await expect(editor(page)).toBeVisible();
  const wizard = page.locator(".notebook-drive-wizard");
  await expect(wizard).toHaveCount(0);
  state.configured = true;
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(wizard).toHaveCount(0);
  await context.setOffline(false);
  await expect(button(page,"Connect Google Drive")).toBeVisible();
  await expect(wizard).toHaveCount(0);
  await button(page,"All notes").click();
  await expect(wizard).toBeVisible();
});

test("a revoked Drive token offers setup without interrupting the app editor", async ({page}) => {
  const state = await driveSetup(page);
  state.connected = state.migrated = true;
  await page.route("**/api/v1/study/notes**", r => {
    state.connected = false;
    return r.fulfill({status:428,json:{error:"Connect Google Drive to use your notebook."}});
  });
  await page.goto(app);
  await expect(page.locator(".notebook-install-banner")).toBeVisible();
  await editor(page).fill("Changed before revocation");
  await expect(button(page,"Connect Google Drive")).toBeVisible();
  await expect(page.locator(".notebook-drive-wizard")).toHaveCount(0);
  await button(page,"Connect Google Drive").click();
  await expect(page.locator(".notebook-drive-wizard")).toBeVisible();
  await expect(page.locator(".notebook-install-banner")).toHaveCount(0);
  await button(page,"Not now").click();
  await expect(editor(page)).toContainText("Changed before revocation");
});

for (const base of ["/notebook", app]) test("Drive setup resumes a blocked note link at " + base, async ({page}) => {
  const state = await driveSetup(page);
  state.connected = true;
  const note = {source_key:"general:locked", title:"Original link", markdown:"Recovered body", version:2};
  await page.route("**/api/v1/study/notes?*", r => state.migrated
    ? r.fulfill({json:{note}})
    : r.fulfill({status:428,json:{error:"Finish moving your existing notes to Google Drive."}}));
  await page.route("**/api/v1/notebook/drive/migrate", r => {
    state.migrated = true;
    return r.fulfill({json:{done:true}});
  });
  await page.goto(base + "?note_source=general%3Alocked");
  const wizard = page.locator(".notebook-drive-wizard");
  if (base === app) await button(page,"Finish moving notes").click();
  await wizard.getByRole("button",{name:"Finish moving notes"}).click();
  await expect(wizard).toHaveCount(0);
  await expect(title(page)).toHaveValue("Original link");
  await expect(editor(page)).toContainText("Recovered body");
});

test("a failed background note does not report an outage for the open note or block its upload", async ({page,context}) => {
  await page.goto(app);
  await mockAccount(page);
  const attempts: string[] = [];
  await context.route("**/api/v1/study/notes", route => {
    const draft = route.request().postDataJSON();
    attempts.push(draft.markdown);
    if (draft.markdown === "Other offline edit")
      return route.fulfill({status:409,json:{error:"Another notebook operation is in progress. Please retry."}});
    return route.fulfill({json:{note:{...draft,version:2}}});
  });
  await page.goto(app + "?note_source=general%3Afixture");
  await expect(editor(page)).toHaveText("From Drive");
  await context.setOffline(true);
  await editor(page).fill("Other offline edit");
  await expect(page.getByText("Saved on this device.",{exact:true}).first()).toBeVisible();
  await button(page,"New note").click();
  await title(page).fill("Open note");
  await editor(page).fill("Active offline edit");
  await expect(page.getByText("Saved on this device.",{exact:true}).first()).toBeVisible();
  await context.setOffline(false);
  await expect.poll(() => attempts).toContain("Other offline edit");
  await expect.poll(() => attempts).toContain("Active offline edit");
  await expect(page.locator(".notebook-save-status")).toContainText("Synced to your notebook.");
  await expect(editor(page)).toHaveText("Active offline edit");
});

for (const base of ["/notebook", app]) test("Sync now retries just the latest edit without closing " + base, async ({page}) => {
  const uploads = await trackUploads(page,true);
  await page.goto(base + "?note_source=general%3Afixture");
  await editor(page).fill("Manual retry");
  const line = page.locator(".notebook-save-status");
  await expect(line).toContainText(/Retrying sync in [1-5]s/);
  await expect(line).not.toContainText("unavailable");
  const first = await line.innerText();
  await expect.poll(() => line.innerText(), {timeout:2500}).not.toBe(first);
  await button(page,"Sync now").click();
  await expect(line).toHaveText("Synced to your notebook.",{timeout:2000});
  await expect(button(page,"Sync now")).toHaveCount(0);
  await expect(editor(page)).toHaveText("Manual retry");
  expect(uploads).toEqual(["Manual retry","Manual retry"]);
});

test("a second failed attempt displays the longer backoff and a newer edit supersedes it", async ({page}) => {
  await page.goto(app);
  await mockAccount(page);
  const uploads: string[] = [];
  await page.route("**/api/v1/study/notes", route => {
    const draft = route.request().postDataJSON();
    uploads.push(draft.markdown);
    if (uploads.length < 3) return route.fulfill({status:502, body:"Bad Gateway"});
    return route.fulfill({json:{note:{...draft,version:2}}});
  });
  await page.goto(app + "?note_source=general%3Afixture");
  await editor(page).fill("Waiting");
  const line = page.locator(".notebook-save-status");
  await expect(line).toContainText(/Retrying sync in [1-5]s/);
  await expect(line).toContainText(/Retrying sync in (10|9|8)s/,{timeout:10000});
  await editor(page).fill("Newest draft");
  await expect(line).toHaveText("Synced to your notebook.");
  expect(uploads).toEqual(["Waiting","Waiting","Newest draft"]);
});

test("installed Notebook suppresses both suggestions only for the matching reader", async ({page}) => {
  await connectDrive(page);
  await page.addInitScript(() => Object.defineProperty(navigator,"getInstalledRelatedApps",{
    value:async () => [{platform:"webapp",id:location.origin + "/notebook/app"}],
  }));
  await page.goto("/notebook");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("notebook-installed:/notebook"))).toBe("1");
  await expect(button(page,"New note")).toBeVisible();
  await expect(page.locator(".notebook-app-card")).toHaveCount(0);
  await page.goto(app);
  await expect(editor(page)).toBeVisible();
  await expect(page.locator(".notebook-install-banner")).toHaveCount(0);
  await page.goto("/quran/notebook");
  await expect(page.locator(".notebook-app-card")).toBeVisible();
});

test("install confirmation reaches other tabs and a new offer clears stale state", async ({page,context}) => {
  await connectDrive(page);
  await context.addInitScript(() => Object.defineProperty(navigator,"getInstalledRelatedApps",{
    value:async () => { throw Error("unavailable"); },
  }));
  await page.goto("/notebook");
  const card = page.locator(".notebook-app-card");
  await expect(card).toBeVisible();
  const other = await context.newPage();
  await other.goto(app);
  await expect(other.locator(".notebook-install-banner")).toBeVisible();
  await other.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(button(page,"New note")).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("beforeinstallprompt")));
  await expect(card).toBeVisible();
  await expect(other.locator(".notebook-install-banner")).toBeVisible();
});

for (const path of [app, "/quran" + app]) {
  test("open note checks for a newly installed app on return at " + path, async ({page}) => {
    await connectDrive(page);
    await page.addInitScript(() => Object.defineProperty(navigator,"getInstalledRelatedApps",{
      value: async () => sessionStorage.getItem("fixture-installed")
        ? [{platform:"webapp",id:location.origin + location.pathname}] : [],
    }));
    await page.goto(path);
    await expect(editor(page)).toBeVisible();
    const banner = page.locator(".notebook-note-dialog .notebook-install-banner");
    await expect(banner).toBeVisible();
    const before = await editor(page).innerText();
    await page.evaluate(() => {
      sessionStorage.setItem("fixture-installed","1");
      window.dispatchEvent(new Event("focus"));
    });
    await expect(banner).toHaveCount(0);
    expect(await editor(page).innerText()).toBe(before);
    await page.reload();
    await expect(editor(page)).toBeVisible();
    await expect(banner).toHaveCount(0);
  });
}

for (const width of [390, 1200]) test("All notes shares the My Notebook tag cloud at " + width, async ({page}) => {
  await page.setViewportSize({width, height:780});
  await connectDrive(page);
  const notes = [["Study","Arabic"],["Study"],["Reading"]].map((tags,i) => ({
    source_key:"general:cloud"+i, title:"Note "+i, markdown:"Example", tags, version:1,
  }));
  await page.route("**/api/v1/notebook/cards", r => r.fulfill({json:{notes,keys:notes.map(n => n.source_key)}}));
  await page.route("**/api/v1/user-settings", r => r.fulfill({json:{settings:{notebook:{reopenLast:false}}}}));
  const cloud = page.locator(".notebook-tag-list:visible");
  const styles = async () => {
    if (width < 992) await button(page,"Filters").click();
    await expect(cloud).toHaveCSS("display","flex");
    await expect(cloud).toHaveCSS("flex-wrap","wrap");
    await expect(cloud.getByTitle("2 notes")).toHaveAccessibleName(/Study.*2 notes/);
    await expect(cloud.locator("small")).toHaveCount(0);
    return cloud.locator("button").evaluateAll(items => items.map(el => {
      const style = getComputedStyle(el);
      return [parseFloat(style.fontSize),Number(style.fontWeight)];
    }));
  };
  await page.goto("/notebook");
  const site = await styles();
  await page.goto(app);
  await expect(page.getByRole("heading",{name:"All notes"})).toBeVisible();
  const standalone = await styles();
  expect(standalone).toEqual(site);
  expect(new Set(standalone.map(([size]) => size)).size).toBe(2);
  await cloud.getByTitle("2 notes").click();
  await expect(page.locator(".notebook-tile")).toHaveCount(2);
});

for (const scenario of ["lost reply","competing edit","changed again"]) {
  test("resolve Notebook versions after a " + scenario, async ({page}) => {
    await connectDrive(page);
    let remote = {source_key:"general:resolve", title:"Shared", markdown:"Original", version:1, revision:"one"};
    const writes: string[] = [];
    await page.route("**/api/v1/notebook/cards", r => r.fulfill({json:{keys:[remote.source_key],notes:[remote]}}));
    await page.route("**/api/v1/study/notes**", r => {
      if (r.request().method() !== "PUT") return r.fulfill({json:{note:remote}});
      const draft = r.request().postDataJSON();
      writes.push(draft.revision);
      if (writes.length === 1) {
        remote = {...remote,version:2,revision:"two",markdown:scenario === "lost reply" ? draft.markdown : "Other device"};
        if (scenario === "lost reply") return r.abort("connectionreset");
      }
      if (draft.revision !== remote.revision)
        return r.fulfill({status:409,json:{error:"Note changed elsewhere."}});
      remote = {...remote,markdown:draft.markdown,version:remote.version+1,revision:"synced"};
      return r.fulfill({json:{note:remote}});
    });
    await page.goto(app + "?note_source=general%3Aresolve");
    await expect(editor(page)).toContainText("Original");
    await editor(page).fill("First change");
    const choice = button(page,"Keep this version");
    if (scenario === "lost reply") {
      await expect(page.locator(".notebook-sync-status")).toContainText("Retrying");
      await editor(page).fill("Next change");
      await expect.poll(() => remote.markdown).toBe("Next change");
      expect(writes).toEqual(["one","one","two"]);
    } else {
      await expect(choice).toBeVisible();
      expect((await choice.boundingBox())!.height).toBeLessThanOrEqual(36);
      if (scenario === "changed again") {
        remote = {...remote,version:3,revision:"three",markdown:"Newer edit"};
        await choice.click();
        await expect(page.locator(".notebook-save-status")).toContainText("changed again");
        expect(writes).toEqual(["one"]);
      }
      await choice.click();
      await expect.poll(() => remote.markdown).toBe("First change");
      expect(writes).toEqual(["one",scenario === "changed again" ? "three" : "two"]);
      await page.getByLabel("More notebook actions").click();
      await button(page,"Version history").click();
      await expect(page.locator(".notebook-history")).toContainText("Other device");
    }
    await expect(choice).toHaveCount(0);
  });
}

for (const path of ["/notebook",app]) for (const width of [1200,390]) {
  test("resize and search both Notebook panels at " + path + " " + width, async ({page}) => {
    const phone = width < 768;
    await page.setViewportSize({width,height:700});
    await connectDrive(page);
    const notes = Array.from({length:32},(_,i) => ({
      source_key:"general:rail"+i, title:"Reading "+i, markdown:i ? "Text" : "# Outline\n\nBody", version:1,
    }));
    await page.route("**/api/v1/notebook/cards",r => r.fulfill({json:{keys:notes.map(n=>n.source_key),notes}}));
    await page.route("**/api/v1/study/notes**",r => r.fulfill({json:{note:notes[0]}}));
    await page.goto(path+"?note_source=general%3Arail0");
    const note = page.getByRole("dialog",{name:"Personal note"});
    for (const side of ["recent","outline"]) {
      const label = side === "recent" ? "Recent notes" : "On this note";
      if (phone) await button(page,label).click();
      const rail = note.locator('[data-side="'+side+'"] .notebook-note-rail');
      const grip = note.locator('[data-side="'+side+'"] [role=separator]');
      await expect(grip).toBeVisible();
      await grip.evaluate(el => Promise.all(el.parentElement!.getAnimations().map(a=>a.finished)));
      const before = (await rail.boundingBox())!.width;
      if (side === "recent") {
        await expect(rail.getByRole("button",{name:"Reading 31",exact:true})).toBeVisible();
        await rail.evaluate(el => el.scrollTop=el.scrollHeight);
        await expect(grip).toBeInViewport({ratio:0.95});
      }
      const box = (await grip.boundingBox())!;
      const x = box.x+box.width/2, y = box.y+box.height/2;
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x+(side==="recent" ? 1 : -1)*(phone ? -50 : 50),y,{steps:5});
      await page.mouse.up();
      const target = before+(phone ? -50 : 50);
      await expect.poll(async () => Math.round((await rail.boundingBox())!.width)).toBe(Math.round(target));
      await grip.press(side==="recent" ? "ArrowRight" : "ArrowLeft");
      await expect(grip).toHaveAttribute("aria-valuenow",String(Math.round(target)+20));
      if (phone) await button(page,"Close "+label).click();
      else {
        await button(page,label).click();
        await expect(grip).toHaveCount(0);
        await button(page,label).click();
        await expect(grip).toHaveAttribute("aria-valuenow",String(Math.round(target)+20));
      }
    }
    if (phone) await button(page,"Recent notes").click();
    const recent = note.locator('[data-side="recent"]');
    await recent.getByRole("searchbox",{name:"Search notes"}).fill("Reading 31");
    await expect(recent.locator(".notebook-rail-item")).toHaveCount(1);
    const refresh = button(page,"Refresh recent notes");
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/v1/notebook/cards",async route => {
      await pending;
      await route.fulfill({json:{keys:notes.map(n=>n.source_key),notes:[],skipped:1}});
    },{times:1});
    await refresh.click();
    await expect(refresh).toBeDisabled();
    await expect(refresh).toHaveAttribute("aria-busy","true");
    await expect(refresh.locator(".bi")).toHaveCSS("animation-name","reader-orbit");
    release();
    await expect(recent.getByRole("alert")).toContainText("Try again");
    await expect(refresh).toBeEnabled();
    notes.push({...notes[31],source_key:"general:new",title:"Reading 31 added"});
    await refresh.click();
    await expect(recent.locator(".notebook-rail-item")).toHaveCount(2);
    await expect(recent.getByRole("alert")).toHaveCount(0);
    await expect(recent.getByRole("searchbox")).toHaveValue("Reading 31");
    await expect(refresh).toHaveAttribute("aria-busy","false");
    await button(page,"All notes").click();
    await expect(page.locator(".notebook-landing")).toBeVisible();
  });
}
