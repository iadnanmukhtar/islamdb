import { test, expect, type Page } from "@playwright/test";

const button = (page:Page, name:string) => page.getByRole("button",{name,exact:true});
const panel = (page:Page) => page.getByRole("dialog",{name:"Notebook settings"});
const editor = (page:Page) => page.getByLabel("Live Markdown note");
const open = async (page:Page) => {
  const note = page.locator(".notebook-workspace");
  await expect(page.locator(".notebook-account:visible")).toBeVisible();
  if (await note.isVisible()) {
    await expect(note.locator(".notebook-account button[aria-label='Notebook settings']")).toHaveCount(0);
    const header = note.getByLabel("More note actions",{exact:true});
    const trigger = await header.isVisible() ? header : note.getByLabel("More notebook actions",{exact:true});
    await trigger.click();
    const menu = note.locator(".ux-overflow-menu[open] > div");
    await expect(menu).toHaveCSS("background-color","rgb(255, 255, 255)");
    await expect(menu.locator(":scope > hr + button:last-child")).toHaveAccessibleName("Notebook settings");
  }
  await button(page,"Notebook settings").click();
  await expect(panel(page)).toBeVisible();
};
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
});

for (const width of [390,1200]) test("Notebook settings preview, cancel, persist and reset at " + width,async ({page}) => {
  await page.setViewportSize({width,height:760});
  await page.goto("/notebook/app?title=Test");
  await editor(page).fill("My draft");
  const paper = page.locator(".notebook-workspace");
  const line = paper.locator(".cm-lineNumbers");
  const size = panel(page).getByRole("slider",{name:"Text size"});
  await open(page);
  await expect(panel(page).locator(".swatches button")).toHaveCount(6);
  await panel(page).getByRole("button",{name:/sage/i}).click();
  await expect(paper).toHaveAttribute("data-note-theme","sage");
  await size.press("ArrowRight");
  await expect(paper.locator(".notebook-note-paper")).toHaveCSS("--notebook-scale","1.05");
  await panel(page).getByRole("switch",{name:"Show line numbers"}).uncheck();
  await expect(line).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(paper).toHaveAttribute("data-note-theme","focus");
  await expect(line).toBeVisible();
  await expect(editor(page)).toHaveText("My draft");
  await open(page);
  await panel(page).getByRole("button",{name:/quiet/i}).click();
  await size.press("ArrowRight");
  await panel(page).getByRole("switch",{name:"Show line numbers"}).uncheck();
  await panel(page).getByRole("switch",{name:"Reopen last note"}).uncheck();
  await button(page,"Save settings").click();
  await expect(panel(page)).toHaveCount(0);
  await expect(editor(page)).toHaveText("My draft");
  await page.goto("/notebook/app");
  await expect(page.getByRole("heading",{name:"All notes"})).toBeVisible();
  await expect(page.locator(".notebook-landing")).toHaveAttribute("data-note-theme","quiet");
  await open(page);
  await expect(size).toHaveValue("105");
  await expect(panel(page).getByRole("switch",{name:"Show line numbers"})).not.toBeChecked();
  await button(page,"Close Notebook settings").click();
  await page.goto("/notebook/app?title=Test");
  await expect(editor(page)).toHaveText("My draft");
  await expect(line).toBeHidden();
  await open(page);
  await button(page,"Restore defaults").click();
  await expect(size).toHaveValue("100");
  await button(page,"Save settings").click();
  await page.goto("/notebook/app");
  await expect(editor(page)).toHaveText("My draft");
  await expect(line).toBeVisible();
});

test("account preferences apply across the site and app and preserve unrelated settings", async ({page,context}) => {
  let saved = {notebook:{theme:"paper",future:true}, audio:{repeat:2}};
  await context.addInitScript(() => {
    localStorage.setItem("islamdb-session",JSON.stringify({uid:"fixture",token:"fixture"}));
    sessionStorage.setItem("sunnah-seen","1");
  });
  const note = {source_key:"general:fixture",title:"Example",markdown:"A draft",version:1};
  await context.route("**/api/v1/login/session",r => r.fulfill({json:{user:{uid:"fixture"}}}));
  await context.route("**/api/v1/notebook/cards",r => r.fulfill({json:{keys:[note.source_key],notes:[note]}}));
  await context.route("**/api/v1/study/notes**",r => r.fulfill({json:{note}}));
  await context.route("**/api/v1/notebook/drive",r => r.fulfill({json:{connected:true,migrated:true}}));
  await context.route("**/api/v1/user-settings",r => {
    if (r.request().method()==="PUT") saved = r.request().postDataJSON().settings;
    return r.fulfill({json:{settings:saved}});
  });
  const site = await context.newPage();
  await site.goto("/notebook?note_source=general%3Afixture");
  await expect(site.locator(".notebook-note-dialog")).toHaveAttribute("data-note-theme","paper");
  await page.goto("/notebook/app?note_source=general%3Afixture");
  await expect(editor(page)).toHaveText(note.markdown);
  await open(page);
  await expect(panel(page)).toContainText("Connected");
  await panel(page).getByRole("button",{name:/sage/i}).click();
  // A second device changes startup and sizing after this panel opened.
  Object.assign(saved.notebook,{textSize:130,reopenLast:false});
  await context.setOffline(true);
  await button(page,"Save settings").click();
  await expect(panel(page).getByRole("alert")).toContainText("Reconnect");
  expect(saved.notebook.theme).toBe("paper");
  await context.setOffline(false);
  await button(page,"Save settings").click();
  await expect(site.locator(".notebook-note-dialog")).toHaveAttribute("data-note-theme","sage");
  expect(saved).toMatchObject({notebook:{theme:"sage",future:true,textSize:130,reopenLast:false},audio:{repeat:2}});
  await open(page);
  await expect(panel(page).getByRole("slider")).toHaveValue("130");
  await expect(panel(page).getByRole("switch",{name:"Reopen last note"})).not.toBeChecked();
  await panel(page).getByText("Open .md files").click();
  await expect(page.locator(".markdown-file-setup")).toBeVisible();
  await button(page,"Done").click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole("link",{name:"Notebook help"})).toHaveAttribute("href",/help\/notebook/);
});

test("offline preferences stay with their owner and a session change cancels preview", async ({page,context}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("islamdb-session") !== null) return;
    localStorage.setItem("islamdb-session",JSON.stringify({uid:"member",token:"fixture"}));
    localStorage.setItem("islamdb-reader-preferences",JSON.stringify({notebook:{theme:"paper"}}));
  });
  await page.route("**/api/v1/login/session",r => r.fulfill({json:{user:{uid:"member"}}}));
  await page.route("**/api/v1/notebook/cards",r => r.fulfill({json:{keys:[],notes:[]}}));
  await page.route("**/api/v1/notebook/drive",r => r.fulfill({json:{connected:true,migrated:true}}));
  await page.route("**/api/v1/user-settings",r => r.fulfill({json:{settings:{notebook:{theme:"sage",textSize:120,reopenLast:false}}}}));
  await page.goto("/notebook/app");
  await open(page);
  const size = panel(page).getByRole("slider");
  await expect(size).toHaveValue("120");
  const other = await context.newPage();
  await other.goto("/notebook/app");
  await other.evaluate(() => localStorage.setItem("islamdb-session","null"));
  await expect(panel(page)).toHaveCount(0);
  await open(page);
  await expect(panel(page).locator('[aria-pressed=true]')).toContainText("Paper",{ignoreCase:true});
  // Session changes reload the document. Keep the app shell reachable while
  // simulating offline startup with no preferences endpoint.
  await page.addInitScript(() => Object.defineProperty(navigator,"onLine",{value:false}));
  await page.route("**/api/v1/user-settings",r => r.abort());
  await other.evaluate(() => localStorage.setItem("islamdb-session",JSON.stringify({uid:"member",token:"fixture"})));
  await expect(panel(page)).toHaveCount(0);
  await open(page);
  await expect(size).toHaveValue("120");
  await expect(panel(page).getByRole("switch",{name:"Reopen last note"})).not.toBeChecked();
});
