import { expect, test } from "@playwright/test";

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook");
  await page.getByRole("button", {name:"Open note: Notebook Sampler", exact:true}).click();
  await expect(page.getByLabel("Live Markdown note")).toBeVisible();
});

test("a private draft follows the reader across pages, reload and full screen", async ({page}) => {
  const button = (name: string) => page.getByRole("button", {name, exact:true});
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("My private draft");
  await button("Minimize note").click();
  await expect(page.locator("dialog.notebook-note-dialog[open]")).toHaveCount(0);
  await expect(page.locator(".notebook-restore")).toContainText("Notebook Sampler");
  expect(await page.evaluate(() => sessionStorage.getItem("islamdb-floating-note"))).not.toContain("My private draft");
  await page.goto("/help/notebook");
  await button("Restore note: Notebook Sampler").click();
  await expect(editor).toHaveText("My private draft");
  await expect(page.locator("dialog.notebook-note-dialog:modal")).toHaveCount(0);
  await page.mouse.move(100, 300);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await editor.fill("Continued while reading");
  await page.reload();
  await expect(editor).toHaveText("Continued while reading");
  await button("Expand note").click();
  await expect(page.locator("dialog.notebook-note-dialog:modal")).toBeVisible();
  await button("Exit full screen").click();
  await expect(page).toHaveURL(/\/help\/notebook$/);
  await expect(editor).toHaveText("Continued while reading");
  await page.getByRole("dialog", {name:"Personal note"}).getByLabel("Close", {exact:true}).click();
  await page.reload();
  await expect(page.locator(".notebook-restore, .notebook-note-dialog")).toHaveCount(0);
});

test("window and format controls fit across phone, tablet and desktop sizes", async ({page}) => {
  const note = page.getByRole("dialog", {name:"Personal note"});
  for (const mini of [false,true]) {
    if (mini) await note.getByLabel("Open mini editor").click();
    for (const width of [320, 375, 420, 421, 575, 576, 767, 768, 991, 992, 1280]) {
      await page.setViewportSize({width,height:800});
      await expect(note.getByLabel("Minimize note")).toBeInViewport({ratio:1});
      const bad = await note.locator(".ui-dialog-heading,.notebook-note-tools,.notebook-note-footer")
        .evaluateAll(elements => elements.filter(e => e.scrollWidth > e.clientWidth + 1 ||
          (e.matches(".notebook-note-tools,.notebook-note-footer") && e.clientHeight > 54)).map(e => e.className));
      expect(bad, "width " + width + " mini " + mini).toEqual([]);
      const bar = note.getByRole("group", {name:"Note formatting"});
      expect(await bar.evaluate(el => el.scrollHeight <= el.clientHeight + 1 &&
        [...el.children].every(child => child.getBoundingClientRect().width > 0))).toBe(true);
      if (width === 320) {
        await bar.hover();
        await page.mouse.wheel(0, 1100);
        await expect(bar.getByRole("link",{name:"Markdown help"})).toBeInViewport({ratio:1});
        await bar.getByLabel("Copy", {exact:true}).focus();
        await expect(bar.getByLabel("Copy", {exact:true})).toBeInViewport({ratio:1});
        await page.mouse.wheel(1100, 0);
        await expect(bar.getByLabel("Insert footnote")).toBeInViewport();
      }
    }
  }
  await page.setViewportSize({width:320,height:650});
  await expect(note.getByLabel("More formatting")).toHaveCount(0);
  await note.getByLabel("More note actions").click();
  await expect(note.getByLabel("Print / Save as PDF")).toBeVisible();
});

test("another account cannot restore the previous owner's floating note", async ({page}) => {
  await page.getByLabel("Minimize note").click();
  await page.evaluate(() => {
    const key = "islamdb-floating-note";
    sessionStorage.setItem(key, JSON.stringify({...JSON.parse(sessionStorage.getItem(key)!), owner:"someone-else"}));
  });
  await page.goto("/help/notebook");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("islamdb-floating-note"))).toBeNull();
  await expect(page.locator(".notebook-restore")).toHaveCount(0);
});

test("tagged notes keep a single footer row and compact save at phone widths", async ({page}) => {
  const note = page.getByRole("dialog", {name:"Personal note"});
  const footer = note.locator(".notebook-note-footer");
  await page.setViewportSize({width:490,height:780});
  await note.getByLabel("Expand note").click();
  await footer.getByLabel("Edit note tags").click();
  const field = footer.getByLabel("Tags separated by spaces");
  await field.fill("riyad intention reflection study reading");
  await field.press("Tab");
  await expect(footer.locator(".ux-pill")).toHaveText(["riyad","intention","+3"]);
  for (const mini of [false,true]) {
    if (mini) {
      await note.getByLabel("Minimize note").click();
      await page.locator(".notebook-restore").click();
    }
    for (const width of [490,390,320]) {
      await page.setViewportSize({width,height:780});
      await expect(footer.getByLabel("Save note")).toBeInViewport({ratio:1});
      expect(await footer.evaluate(el => el.scrollWidth <= el.clientWidth && el.clientHeight < 52)).toBe(true);
      expect((await footer.getByLabel("Save note").boundingBox())!.width).toBeLessThanOrEqual(40);
    }
    await footer.locator('summary[aria-label="Text size"]').click();
    await footer.getByRole("slider").press("ArrowRight");
    await expect(footer.getByRole("slider")).toHaveValue(mini ? "110" : "105");
    await page.keyboard.press("Escape");
    await footer.getByLabel("More notebook actions").click();
    await expect(footer.getByLabel("Download Markdown")).toBeInViewport({ratio:1});
    await page.keyboard.press("Escape");
  }
});

test("phone drawers overlay the full writing area and dismiss after a selection", async ({page}) => {
  await page.setViewportSize({width:390, height:750});
  const note = page.getByRole("dialog", {name:"Personal note"});
  const paper = note.locator(".notebook-note-paper");
  const recent = note.getByRole("button",{name:"Recent notes",exact:true});
  const outline = note.getByRole("button",{name:"On this note",exact:true});
  await note.getByLabel("Expand note").click();
  await expect(note.locator(".notebook-note-rail:visible")).toHaveCount(0);
  const writing = await paper.boundingBox();
  expect(writing!.width).toBe(390);
  const statusHeight = (await note.locator(".notebook-sync-status").boundingBox())!.height;
  expect(statusHeight).toBeLessThan(42);
  expect(writing!.height + statusHeight).toBeGreaterThan(640);
  await recent.click();
  const left = page.getByRole("dialog",{name:"Recent notes"});
  await expect(left).toBeVisible();
  await expect.poll(async () => (await left.boundingBox())!.x).toBe(0);
  expect(await paper.boundingBox()).toEqual(writing);
  await page.mouse.click(370,400);
  await expect(left).toBeHidden();
  await outline.click();
  const right = page.getByRole("dialog",{name:"On this note"});
  await expect(right).toBeVisible();
  await expect.poll(async () => {
    const r = (await right.boundingBox())!;
    return r.x + r.width;
  }).toBe(390);
  await right.getByText("Formatting reference",{exact:false}).first().click();
  await expect(right).toBeHidden();
  await expect.poll(() => paper.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await recent.click();
  await left.getByText("Notebook Sampler",{exact:true}).click();
  await expect(left).toBeHidden();
  await recent.click();
  await page.setViewportSize({width:1024,height:750});
  await expect(note.locator(".notebook-note-rail:visible")).toHaveCount(2);
  await expect(note.locator(".notebook-drawer")).toHaveCount(0);
});

test("notebook and active mini notes suppress page ads", async ({page}) => {
  await expect(page.locator('script[src*="adsbygoogle.js"]')).toHaveCount(0);
  await page.getByLabel("Open mini editor").click();
  await page.route("**/adsbygoogle.js*", route => route.fulfill({contentType:"application/javascript",body:""}));
  await page.goto("/quran:2:255");
  await expect(page.locator("h1").first()).toHaveText("Quran 2:255");
  await expect(page.locator(".notebook-mini[open]")).toBeVisible();
  await page.evaluate(() => {
    const ad = document.createElement("ins");
    ad.className = "adsbygoogle";
    ad.style.cssText = "display:block;position:fixed;bottom:0;width:100px;height:40px";
    document.body.append(ad);
  });
  const ad = page.locator("body > ins.adsbygoogle");
  await expect(ad).toBeHidden();
  await expect(page.locator("#below-content-ad ins")).toHaveCount(0);
  await page.getByLabel("Minimize note").click();
  await expect(ad).toBeVisible();
  await expect(page.locator("#below-content-ad ins")).toHaveCount(1);
  await page.locator(".notebook-restore").click();
  await expect(ad).toBeHidden();
  await expect(page.locator("#below-content-ad ins")).toHaveCount(0);
});

test("minimized drafts with identical titles restore independently", async ({page}) => {
  const editor = page.getByLabel("Live Markdown note");
  const minimize = page.getByLabel("Minimize note");
  const icons = page.getByRole("button", {name:"Restore note: Same title", exact:true});
  for (const draft of ["First draft", "Second draft"]) {
    if (draft === "Second draft") await page.goto("/notebook?title=Another");
    await page.getByRole("textbox", {name:"Title", exact:true}).fill("Same title");
    await editor.fill(draft);
    await minimize.click();
  }
  await page.reload();
  await expect(icons).toHaveCount(2);
  await icons.first().hover();
  const preview = page.locator(".notebook-dock-preview");
  await expect(preview).toContainText("First draft");
  await expect(preview).toHaveCSS("width", "280px");
  await icons.last().click();
  await expect(editor).toHaveText("Second draft");
  await minimize.click();
  await expect(icons).toHaveCount(2);
  await icons.first().click();
  await expect(editor).toHaveText("First draft");
  await page.getByRole("dialog", {name:"Personal note"}).getByLabel("Close", {exact:true}).click();
  await page.reload();
  await expect(icons).toHaveCount(1);
  await icons.click();
  await expect(editor).toHaveText("Second draft");
});

test("opening another notebook card keeps the previous draft docked", async ({page}) => {
  const dialog = page.getByRole("dialog", {name:"Personal note"});
  const minimize = dialog.getByLabel("Minimize note");
  const editor = page.getByLabel("Live Markdown note");
  const restore = (title:string) => page.getByRole("button", {name:"Restore note: " + title, exact:true});
  await dialog.getByLabel("Close", {exact:true}).click();
  await page.goto("/notebook?title=Research");
  await editor.fill("Private research draft");
  await minimize.click();
  await expect(restore("Research")).toBeVisible();
  await page.getByRole("button", {name:"Open note: Notebook Sampler", exact:true}).click();
  await expect(editor).toBeVisible();
  await minimize.click();
  await expect(restore("Research")).toBeVisible();
  await expect(restore("Notebook Sampler")).toBeVisible();
  await restore("Research").click();
  await expect(editor).toHaveText("Private research draft");
  await editor.fill("Updated research");
  await restore("Notebook Sampler").click();
  await expect(restore("Research")).toBeVisible();
  await dialog.getByLabel("Close", {exact:true}).click();
  await page.reload();
  await restore("Research").click();
  await expect(editor).toHaveText("Updated research");
});

test("prefilled drafts survive mobile overflow, reload and full-screen changes", async ({page}) => {
  await page.setViewportSize({width:320, height:760});
  const minimize = page.getByLabel("Minimize note");
  await minimize.click();
  for (const title of ["First", "Second", "Third"]) {
    await page.goto("/notebook?title=" + title);
    await expect(page.getByRole("textbox", {name:"Title", exact:true})).toHaveValue(title);
    await minimize.click();
    await expect(page.getByRole("button", {name:"Open note: " + title, exact:true})).toBeVisible();
  }
  await page.reload();
  const more = page.getByLabel("More minimized notes");
  await expect(more).toHaveText("+2");
  await more.click();
  await page.locator(".notebook-dock-list").getByText("Third").click();
  await expect(page.getByRole("textbox", {name:"Title", exact:true})).toHaveValue("Third");
  await page.getByLabel("Expand note").click();
  await minimize.click();
  await expect(more).toHaveText("+2");
  await page.setViewportSize({width:1024,height:760});
  await expect(page.locator(".notebook-restore")).toHaveCount(4);
});

test("a failed remote restore stays docked for retry", async ({page}) => {
  const key = "item:123";
  await page.evaluate(key => {
    localStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture",token:"fixture"}));
    sessionStorage.setItem("islamdb-floating-note", JSON.stringify({owner:"fixture", keys:[key], mini:key}));
  }, key);
  await page.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"fixture"}}}));
  let attempts = 0;
  await page.route("**/api/v1/study/notes**", r => ++attempts === 1
    ? r.fulfill({status:503,json:{error:"Try again"}})
    : r.fulfill({json:{note:{source_key:key,title:"Recovered",markdown:"Back online",version:1}}}));
  await page.addInitScript(() => Object.defineProperty(navigator, "onLine", {value:false, configurable:true}));
  await page.goto("/help/notebook");
  const icon = page.locator(".notebook-restore");
  await expect(icon).toBeVisible();
  expect(attempts).toBe(0);
  await page.evaluate(() => Reflect.deleteProperty(navigator, "onLine"));
  await icon.click();
  await expect.poll(() => attempts).toBe(1);
  await icon.click();
  await expect(page.getByLabel("Live Markdown note")).toHaveText("Back online");
});
