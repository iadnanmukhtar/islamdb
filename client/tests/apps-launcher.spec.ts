import { expect, test, type Page } from "@playwright/test";

const menu = (page: Page) => page.locator("#offcanvas-topnav");
const pinned = (page: Page) => menu(page).locator(".apps-pinned a");
const action = (page: Page, name: string) => menu(page).getByRole("button", {name, exact:true});
const tile = (page: Page, label: string) => menu(page).locator("li button").filter({
  has: page.getByText(label, {exact:true}),
});
const defaults = ["Mushaf", "My Bookmarks", "Mudhakkir review"];
async function open(page: Page) {
  await page.getByRole("button", {name:"Open menu", exact:true}).click();
  await expect(menu(page)).toHaveClass(/\bshow\b/);
}
async function close(page: Page) {
  await action(page, "Close menu").click();
  await expect(menu(page)).toBeHidden();
}

test.beforeEach(async ({context}) => {
  await context.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const member of [false, true]) {
  test("every app can be pinned and unpinned in order as " + (member ? "a member" : "a guest"), async ({page}) => {
    if (member) {
      await page.addInitScript(() => localStorage.setItem("islamdb-session", JSON.stringify({uid:"member",token:"fixture"})));
      await page.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"member"}}}));
    }
    await page.setViewportSize({width:member ? 1200 : 390, height:800});
    await page.goto(member ? "/quran" : "/");
    await open(page);
    const order = member ? ["Mushaf", "My Notebook", "Mudhakkir review"] : [...defaults];
    await expect(pinned(page)).toHaveText(order);
    const count = await menu(page).locator("li a").count();
    await action(page, "Edit pins").click();
    const add = menu(page).locator('li button[aria-pressed="false"]');
    for (const label of await add.locator("span").allTextContents()) {
      await tile(page, label).click();
      order.push(label);
      await expect(tile(page, label).locator("small")).toHaveText(String(order.length));
    }
    expect(order.length).toBe(count);
    expect(count).toBeGreaterThan(6);
    await action(page, "Done").click();
    await expect(pinned(page)).toHaveText(order);
    await expect(menu(page).getByText("No matching tools.")).toHaveCount(0);
    await expect(menu(page).locator(".ux-menu-group")).toHaveCount(0);
    await page.reload();
    await open(page);
    await expect(pinned(page)).toHaveText(order);
    await action(page, "Edit pins").click();
    const [removed] = order.splice(2, 1);
    await tile(page, removed).click();
    await expect(tile(page, order[2]).locator("small")).toHaveText("3");
    await tile(page, removed).click();
    order.push(removed);
    await action(page, "Done").click();
    await expect(pinned(page)).toHaveText(order);
    await action(page, "Edit pins").click();
    for (const label of order.reverse()) await tile(page, label).click();
    await action(page, "Done").click();
    await page.reload();
    await open(page);
    await expect(menu(page).locator(".apps-pinned")).toHaveCount(0);
    await expect(menu(page).locator(".ux-menu-group a")).toHaveCount(count);
  });
}

test("search, keyboard edits, compact rows and pinned navigation", async ({page}) => {
  await page.goto("/");
  await open(page);
  const search = menu(page).getByRole("searchbox");
  await search.fill("nonexistent");
  await expect(menu(page).getByRole("status")).toHaveText("No matching tools.");
  await search.fill("hifz");
  await action(page, "Edit pins").click();
  await expect(search).toHaveValue("hifz");
  await expect(menu(page).locator("li button")).toHaveCount(2);
  const practice = tile(page, "Practice");
  await practice.press("Space");
  await expect(practice).toBeFocused();
  await expect(practice).toHaveAttribute("aria-pressed", "true");
  await action(page, "Done").click();
  await expect(pinned(page)).toHaveText([...defaults, "Practice"]);
  for (const width of [1200, 390, 320]) {
    await page.setViewportSize({width,height:800});
    const rows = await pinned(page).evaluateAll(links => links.map(link => link.getBoundingClientRect()));
    expect(rows[0].top).toBe(rows[1].top);
    expect(rows[2].top).toBeGreaterThan(rows[1].top);
    expect(rows[0].height).toBeGreaterThanOrEqual(44);
    expect(rows[0].height).toBeLessThan(70);
    expect(rows[1].right).toBeLessThanOrEqual(width);
  }
  await search.fill("Practice");
  await expect(menu(page).locator("li a")).toHaveCount(1);
  await action(page, "Edit pins").click();
  await practice.press("Enter");
  await action(page, "Done").click();
  await expect(pinned(page)).toHaveText(defaults);
  await expect(pinned(page).first()).toHaveCSS("flex-direction","column");
  await action(page, "Edit pins").click();
  await tile(page, "Help").click();
  await close(page);
  await open(page);
  await pinned(page).filter({hasText:"Help"}).click();
  await expect(page).toHaveURL("/help");
  await expect(menu(page)).toBeHidden();
});

test("two open menus share edits and keep each account and guest separate", async ({page,context}) => {
  await context.route("**/api/v1/login/session", route => {
    const uid = route.request().headers().authorization?.replace("Bearer fixture-", "");
    return route.fulfill({json:{user:uid ? {uid} : null}});
  });
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto("/");
    await open(tab);
    await action(tab,"Edit pins").click();
  }
  await tile(page,"Tafsir").click();
  await expect(tile(other,"Tafsir")).toHaveAttribute("aria-pressed","true");
  await tile(other,"History").click();
  await action(page,"Done").click();
  await expect(pinned(page)).toHaveText([...defaults,"Tafsir","History"]);
  await tile(other,"Tafsir").click();
  await expect(pinned(page)).toHaveText([...defaults,"History"]);
  async function switchTo(uid: string) {
    // The reader reloads when another tab signs in or out.
    const reload = page.waitForEvent("domcontentloaded");
    await other.evaluate(id => localStorage.setItem("islamdb-session",
      JSON.stringify(id ? {uid:id,token:"fixture-" + id,admin:false} : null)),uid);
    await reload;
    await open(page);
  }
  await switchTo("a");
  await expect(pinned(page)).toContainText(["My Notebook"]);
  await action(page,"Edit pins").click();
  await tile(page,"Profile").click();
  await switchTo("b");
  await expect(pinned(page)).toHaveText(["Mushaf","My Notebook","Mudhakkir review"]);
  await switchTo("a");
  await expect(pinned(page)).toContainText(["Profile"]);
  await switchTo("");
  await expect(pinned(page)).toHaveText([...defaults,"History"]);
  await expect(menu(page).getByText("Profile")).toHaveCount(0);
});

test("an edit from a stale account cannot overwrite either list", async ({page}) => {
  await page.goto("/");
  await open(page);
  await action(page,"Edit pins").click();
  await page.evaluate(() => localStorage.setItem("islamdb-session", JSON.stringify({uid:"member",token:"fixture"})));
  await tile(page,"Help").click();
  await expect(pinned(page)).toHaveText(["Mushaf","My Notebook","Mudhakkir review"]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("islamdb-apps:")))).toEqual([]);
});

test("invalid, duplicate, restricted and unavailable pins recover safely", async ({page}) => {
  await page.goto("/");
  const save = (value: string) => page.evaluate(v => localStorage.setItem("islamdb-apps:guest",v),value);
  await save("{invalid");
  await open(page);
  await expect(pinned(page)).toHaveText(defaults);
  await close(page);
  await save(JSON.stringify(["/help","/help",null,"/notebook","/unknown","/books"]));
  await open(page);
  await expect(pinned(page)).toHaveText(["Help","All Books"]);
  await page.evaluate(() => Object.defineProperty(window,"localStorage",{
    get() { throw new DOMException("Storage denied", "SecurityError"); },
  }));
  await close(page);
  await open(page);
  await action(page,"Edit pins").click();
  await tile(page,"Tafsir").click();
  await close(page);
  await open(page);
  await expect(pinned(page)).toHaveText([...defaults,"Tafsir"]);
});
