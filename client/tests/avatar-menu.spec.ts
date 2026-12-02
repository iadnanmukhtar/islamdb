import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`avatar menu navigation and sign-out at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:850});
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      if (!sessionStorage.getItem("avatar-test-started")) {
        sessionStorage.setItem("avatar-test-started", "1");
        sessionStorage.setItem("islamdb-session", JSON.stringify({uid:"reader",token:"test"}));
      }
    });
    await page.route("**/api/v1/login/session", route => route.fulfill({json:{user:{uid:"reader",name:"Test Reader"}}}));
    await page.goto("/quran/1/1");
    const trigger = page.getByRole("button",{name:"Profile menu"});
    const menu = page.locator(".avatar-menu-list");
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(menu.getByText("Test Reader")).toBeVisible();
    await expect(menu.getByRole("link")).toHaveText(["Profile","Notebook","Bookmarks","Settings"]);
    await expect(menu.getByRole("switch")).toHaveCount(0);
    const box = await menu.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x+box!.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("ArrowDown");
    await expect(menu.getByRole("link",{name:"Profile"})).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    for (const [label,href] of [["Settings","/quran/settings"],["Profile","/community/mine"],["Notebook","/notebook"],["Bookmarks","/bookmarks"],["Settings","/settings"]]) {
      await trigger.click();
      const link = menu.getByRole("link",{name:label,exact:true});
      await expect(link).toHaveAttribute("href",href);
      await link.click();
      await expect(page).toHaveURL(url => url.pathname === href);
      await expect(menu).toBeHidden();
    }
    await trigger.click();
    await expect(menu.getByRole("link",{name:"Settings"})).toHaveAttribute("aria-current","page");
    await menu.getByRole("button",{name:"Sign out"}).click();
    await expect(trigger).toHaveCount(0);
    expect(await page.evaluate(()=>sessionStorage.getItem("islamdb-session"))).toBeNull();
  });
}

test("verified admin has a console link and a persistent edit mode",async ({page})=>{
  await page.addInitScript(()=>{
    sessionStorage.setItem("sunnah-seen","1");
    sessionStorage.setItem("islamdb-session",JSON.stringify({uid:"admin-fixture",token:"fixture"}));
  });
  await page.route("**/api/v1/login/session",route=>route.fulfill({json:{user:{uid:"admin-fixture",email:"admin@example.test",admin:true}}}));
  await page.route("**/api/v1/account/admin-link",route=>route.fulfill({json:{href:"https://hadithunlocked.com/admin"}}));
  await page.goto("/account");
  const trigger=page.getByRole("button",{name:"Profile menu"});
  await trigger.click();
  const menu=page.locator(".avatar-menu-list");
  await expect(menu.getByRole("link",{name:"Admin"})).toHaveAttribute("href","https://hadithunlocked.com/admin");
  await page.evaluate(()=>document.body.dataset.editModePage="kept");
  await menu.getByRole("switch",{name:"Edit mode"}).click();
  await expect(menu).toBeHidden();
  await trigger.click();
  await expect(menu.getByRole("switch")).toBeChecked();
  expect(await page.evaluate(()=>document.cookie.split("; ").includes("editMode=1"))).toBe(true);
  expect(await page.evaluate(()=>document.body.dataset.editModePage)).toBe("kept");
});
