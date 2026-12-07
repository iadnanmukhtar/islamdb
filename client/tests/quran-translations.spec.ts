import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1280]) {
  test("compare Quran 6:82 from Study at " + width, async ({page}) => {
    await page.setViewportSize({width, height:850});
    await page.goto("/quran:6:82");
    await page.locator(".quran-study-hero").getByLabel("View translations").click();
    await page.getByRole("dialog").getByLabel("Open full page").click();
    const reader = page.locator(".quran-translations");
    const entry = reader.locator(".ayah-translation-entry").filter({has: page.locator("summary strong", {hasText:"Khattab"})});
    await expect(entry).toBeVisible();
    await expect(reader.getByLabel("Reading location")).toContainText("Passage 9");
    await expect(reader.locator(".quran-study-hero .arabic")).toHaveCSS("font-family", /Hafs/);
    const marker = entry.locator(".footnote-ref a").first();
    await marker.click();
    const back = entry.getByRole("link", {name:"Return to footnote reference"});
    await expect(back).toHaveAttribute("href", "#" + await marker.getAttribute("id"));
    await back.click();
    await entry.locator("summary strong").click();
    await expect(entry.locator(".ayah-translation-text")).toBeHidden();
    await reader.getByLabel("Use Bridges as preferred translation").click();
    await expect(reader.locator(".quran-study-attribution")).toContainText("Bridges");
    await expect(reader.locator(".quran-study-hero-translation")).toContainText("not confounded their faith");
    await reader.getByLabel("Next ayah").click();
    await expect(page).toHaveURL(/translations\/quran:6:83$/);
    await expect(reader.locator(".quran-study-attribution")).toContainText("Bridges");
    const heroTafsir = reader.locator(".quran-study-hero .reading-action-bar").getByRole("button", {name:"View tafsir"});
    await expect(heroTafsir.locator(".bi-tafsir")).toBeVisible();
    await heroTafsir.click();
    await expect(page.getByRole("dialog").getByRole("heading")).toContainText("6:83");
    await page.getByRole("dialog").getByLabel("Close", {exact:true}).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

for (const width of [390, 1280]) {
  test("translation list settings, nested headings and reflection disclosure at " + width, async ({page}) => {
    await page.setViewportSize({width, height:850});
    await page.goto("/quran/translations/quran:6:82");
    const entries = page.locator(".quran-translations .ayah-translation-entry");
    const names = entries.locator("summary strong");
    await expect(names.first()).toHaveText("Saheeh Int'l");
    const bridges = entries.filter({has: page.getByRole("checkbox", {name:"Show Bridges",exact:true})});
    await bridges.getByRole("checkbox").uncheck();
    await expect(names.last()).toHaveText("Bridges");
    await expect(bridges.locator(".ayah-translation-text")).toBeHidden();
    await page.reload();
    await expect(names.last()).toHaveText("Bridges");
    await bridges.getByRole("checkbox").check();
    await bridges.getByRole("button",{name:"Reorder Bridges"}).press("ArrowUp");
    await expect(names.nth(2)).toHaveText("Bridges");
    await page.reload();
    await expect(names.nth(2)).toHaveText("Bridges");
    const hero = page.locator(".quran-study-hero");
    await expect(hero.getByLabel("Study selected ayah")).toHaveAttribute("href","/quran:6:82");
    await hero.getByLabel("View reflections").click();
    await expect(page.locator("#comments")).not.toHaveAttribute("open");
    await expect(page.locator("#comments").getByRole("textbox")).toHaveCount(0);
    const signIn = page.getByRole("status").filter({hasText:"sign in"});
    await expect(signIn).toBeVisible();
    await signIn.getByLabel("Dismiss").click();
    const menu = page.getByRole("navigation",{name:"Book navigation"});
    if (width < 992) await menu.locator("summary").click();
    const headings = width < 992 ? menu : page.getByRole("navigation",{name:"Chapter headings"});
    await headings.getByRole("link",{name:/Deniers would reject even a written book/}).click();
    await expect(page).toHaveURL(/translations\/quran:6:7$/);
    const current=width < 992 ? page.locator(".reader-section-nav tr[aria-current]") : headings.locator("[aria-current]");
    await expect(current).toContainText("Deniers would reject");
  });
}

test("signed-in Translations opens one ayah thread and posts to the displayed source", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture",token:"fixture"})));
  await page.route("**/api/v1/user-settings", route => route.fulfill({json:{settings:{}}}));
  await page.route("**/api/v1/likes/**", route => route.fulfill({json:{likes:0,liked:false}}));
  await page.route("**/api/v1/login/session", route => route.fulfill({json:{user:{uid:"fixture", name:"Reader"}}}));
  let saved = "";
  await page.route("**/api/v1/comments/**", route => {
    expect(new URL(route.request().url()).pathname).toBe("/api/v1/comments/205282");
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.type).toBe("hadith");
      saved = body.text;
      return route.fulfill({json:{ok:true}});
    }
    return route.fulfill({json:saved ? [{id:1,text:saved,html:"<p><strong>Fixture reflection</strong></p><p>Closing line</p>",user:{name:"Reader"}}] : []});
  });
  await page.goto("/quran/translations/quran:6:82");
  const discussion = page.locator("details#comments");
  await expect(discussion).not.toHaveAttribute("open");
  await page.locator(".quran-study-hero").getByLabel("View reflections").click();
  const editor = discussion.getByRole("textbox", {name:"Your reflection"});
  await expect(editor).toHaveAttribute("contenteditable", "true");
  await editor.fill("**Fixture reflection**\n\nClosing line");
  await expect(editor.locator("strong")).toHaveText("Fixture reflection");
  await editor.locator("strong").click();
  await expect(editor).toContainText("**Fixture reflection**");
  await discussion.getByRole("button",{name:"Post",exact:true}).click();
  await expect(discussion.locator("article .community-reading-body strong")).toHaveText("Fixture reflection");
  expect(saved).toContain("**Fixture reflection**\n\nClosing line");
  expect(saved).toContain("[Quran 6:82](/quran:6:82)");
  await expect(page.locator(".discussion-disclosure")).toHaveCount(1);
});

test("arrow keys navigate translations and stay within an open tafsir dialog", async ({page}) => {
  await page.goto("/quran/translations/quran:6:82");
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/translations\/quran:6:83$/);
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/translations\/quran:6:82$/);
  await page.locator(".quran-study-hero").getByLabel("View tafsir").click();
  const dialog = page.getByRole("dialog");
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("heading")).toContainText("6:83");
  await expect(page).toHaveURL(/translations\/quran:6:82$/);
  await dialog.getByLabel("Close",{exact:true}).click();
  const select = page.getByRole("combobox",{name:"Quran script"});
  await select.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/translations\/quran:6:82$/);
});

test("translation contents and surah shortcuts keep the selected book in Study", async ({ page, request }) => {
  const book = "/quran/en-pickthall";
  const redirect = await request.get(book + "/2?ayah=2:3", { maxRedirects: 0 });
  expect(redirect.status()).toBe(302);
  const target = new URL(redirect.headers().location, redirect.url());
  expect(target.pathname + target.search).toBe(book + "/2/1?ayah=2:3");

  await page.goto(book);
  const details = page.locator("#toc-details-toggle");
  await expect(details).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#toc-surahs tr[data-chapter]")).toHaveCount(114);
  await details.click();
  await expect(page.locator("#book-details")).toContainText("Muhammad Marmaduke Pickthall");
  await page.getByRole("tab", {name:"Juz/Siparas"}).click();
  await expect(page.locator("#toc-juz a").first()).toHaveAttribute("href", book + "/juz/1");
  await page.getByRole("tab", {name:"Surahs"}).click();
  await page.locator('#toc-surahs a[href="' + book + '/2/1"]').first().click();
  await expect(page.locator('[data-reader-quran-book="en-pickthall"]').first()).toBeVisible();
  await page.goto(book + "/2/2");
  await page.getByLabel("Reading location").first().locator('a[href="' + book + '/2"]').first().click();
  await expect(page).toHaveURL(/\/quran\/en-pickthall\/2\/1$/);
  await expect(page.locator('[data-reader-quran-book="en-pickthall"]').first()).toBeVisible();
});
