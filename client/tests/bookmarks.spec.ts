import { expect, test, type Page } from "@playwright/test";

async function account(page: Page, initial: Record<string, any>, initialContent: any[] = []) {
  let settings = initial, content = initialContent;
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "fixture", token: "fixture" }));
  });
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: {uid:"fixture",name:"Fixture reader"} } }));
  await page.route("**/api/v1/user-settings", async route => {
    if (route.request().method() === "PUT") settings = route.request().postDataJSON().settings;
    await route.fulfill({ json: { settings } });
  });
  await page.route("**/api/v1/content-items/bookmarks", async route => {
    if (route.request().method() === "DELETE") content = [];
    await route.fulfill({json:{items:content}});
  });
  await page.route("**/api/v1/content-items/*/bookmark", async route => {
    expect(route.request().postDataJSON()).toEqual({enabled:false});
    content = content.filter(row => !route.request().url().endsWith("/" + row.id + "/bookmark"));
    await route.fulfill({json:{saved:true}});
  });
  return () => settings;
}

for (const width of [390, 1440]) {
  test("all bookmark sources share removable reader rows at " + width, async ({page}) => {
    await page.setViewportSize({width,height:900});
    const snapshot = await account(page, {
      unrelated: "keep", bookmarks:{mushafPage:2, hadiths:[204673,17,18],headings:[42,43,44],tafsirs:["tabari:1:1"]},
      bookmarkMetadata:{
        hadiths:{17:{title:"Hadith one",url:"/bukhari:1"},18:{title:"History one",url:"/history:1"}},
        headings:{42:{title:"Revelation",title_ar:"الوحي",url:"/bukhari/1"},
          43:{title:"al-Fātiḥah",ref:"quran/1",url:"/quran/1"},
          44:{title:"Juz 2",ref:"juz:2",url:"/quran:2:142"}},
      },
    }, [
      {id:86,source_key:"sharh:42",title:"Explanation",url:"/sharh/mukhtalif-ibnqutaybah/bukhari:182#note-sharh-42"},
      {id:87,source_key:"intro:42",title:"Introduction",url:"/bukhari/1#note-intro-42"},
      {id:88,source_key:"tafsir-heading:tabari:1.1",title:"Tafsir heading",url:"/quran/tafsir/tabari/1/1"},
    ]);
    await page.goto("/bookmarks");
    const main = page.locator("main.bookmarks-page");
    await expect(main.locator(".bookmarks-entry")).toHaveCount(11);
    for (const heading of ["Quran pages","Quran passages","Tafsir passages","Surahs","Quran divisions","Hadith chapters and sections","Hadiths","History and Sirah passages","Sharḥ","Introductions","Tafsir headings"])
      await expect(main.getByRole("heading",{name:heading,exact:true})).toBeVisible();
    await expect(main.getByText("الوحي")).toBeVisible();
    await expect(main.getByRole("link",{name:"al-Baqarah 2:255"})).toHaveAttribute("href","/quran:2:255");
    await expect(main.locator(".hadith-detail-link")).toHaveCount(1);
    await main.getByRole("button",{name:"Ayah actions for Quran 2:255",exact:true}).click();
    await page.getByRole("menuitem",{name:"Translations"}).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await main.getByRole("link",{name:"Hadith one"}).click();
    await expect(page).toHaveURL(/\/bukhari:1$/);
    await page.goBack();
    await main.getByRole("button",{name:"Remove Explanation",exact:true}).click();
    await expect(main.getByRole("heading",{name:"Sharḥ",exact:true})).toHaveCount(0);
    await main.getByRole("button",{name:"Remove Revelation",exact:true}).click();
    await expect(main.getByRole("button",{name:"Remove Revelation",exact:true})).toHaveCount(0);
    await page.reload();
    await expect(main.locator(".bookmarks-entry")).toHaveCount(9);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await main.getByRole("button",{name:"Clear all"}).click();
    await expect(main.getByText("You have not bookmarked any content yet.")).toBeVisible();
    expect(snapshot().unrelated).toBe("keep");
    await page.reload();
    await expect(main.locator(".bookmarks-entry")).toHaveCount(0);
  });
}

test("Mushaf position, Juz and Manzil save from their reader controls", async ({page}) => {
  const snapshot = await account(page,{bookmarks:{mushafPage:3,headings:[1]},bookmarkMetadata:{headings:{1:{title:"Existing chapter",url:"/bukhari/1"}}}});
  await page.goto("/quran/page/2");
  const mark = page.getByRole("button",{name:"Bookmark Mushaf page 2"});
  await mark.click();
  await expect(mark).toHaveAttribute("aria-pressed","true");
  await page.reload();
  await expect(mark).toHaveAttribute("aria-pressed","true");
  await page.goto("/quran");
  const juz = page.getByRole("button",{name:"Bookmark Juz 2",exact:true});
  await juz.click();
  await expect(juz).toHaveAttribute("aria-pressed","true");
  await page.getByRole("tab",{name:"Manzils"}).click();
  const manzil = page.getByRole("button",{name:"Bookmark Manzil 1",exact:true});
  await manzil.click();
  await expect(manzil).toHaveAttribute("aria-pressed","true");
  await page.goto("/bookmarks");
  await expect(page.getByRole("link",{name:"Page 2",exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:"Juz 2",exact:true})).toHaveAttribute("href","/quran:2:142");
  await expect(page.getByRole("link",{name:"Manzil 1",exact:true})).toHaveAttribute("href","/quran:1:1");
  expect(snapshot().bookmarks.headings).toContain(1);
  expect(snapshot().bookmarks.headings).toHaveLength(2);
});

test("a saved passage and its opening ayah coexist", async ({page}) => {
  const snapshot = await account(page,{});
  await page.goto("/quran/2/1");
  const range = page.getByRole("button",{name:"Bookmark this Quran passage",exact:true}).first();
  await range.click();
  await expect(range).toHaveAttribute("aria-pressed","true");
  const ref = Object.keys(snapshot().locationBookmarks)[0].split("-")[0];
  await page.goto("/" + ref);
  const ayah = page.getByRole("button",{name:"Bookmark this ayah",exact:true}).first();
  await expect(ayah).toHaveAttribute("aria-pressed","false");
  await ayah.click();
  await expect(ayah).toHaveAttribute("aria-pressed","true");
  await page.goto("/bookmarks");
  const section = page.locator(".bookmarks-section").filter({has:page.getByRole("heading",{name:"Quran passages"})});
  await expect(section.locator("li")).toHaveCount(2);
  await section.locator("li").first().getByRole("button",{name:/^Remove/}).click();
  await expect(section.locator("li")).toHaveCount(1);
  expect(Object.keys(snapshot().locationBookmarks)).toHaveLength(1);
});


test("signed-out, content-only and failed-load bookmark states", async ({page}) => {
  await page.goto("/bookmarks");
  await expect(page.getByText("You have not bookmarked any content yet.")).toBeVisible();
  await expect(page.getByRole("button",{name:"Clear all"})).toHaveCount(0);
  await account(page, {}, [{id:12,source_key:"heading-sharh:12",title:"Chapter commentary",url:"/sharh/example/1#note-heading-sharh-12"}]);
  await page.route("**/api/v1/content-items/bookmarks", route => route.fulfill({
    status:503,json:{error:"Bookmarks temporarily unavailable"},
  }),{times:1});
  await page.reload();
  await expect(page.getByText("Bookmarks temporarily unavailable")).toBeVisible();
  await page.getByRole("button",{name:"Retry"}).click();
  await expect(page.getByRole("heading",{name:"Sharḥ",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Clear all"}).click();
  await expect(page.getByText("You have not bookmarked any content yet.")).toBeVisible();
});

test("books, authored introductions, tafsir headings and Community articles reopen at their source", async ({page}) => {
  await account(page,{});
  for (const [url,label] of [
    ["/bukhari","Bookmark this book"],
    ["/adab/introduction","Bookmark this introduction"],
    ["/quran/tafsir/mokhtasar/quran:2:143","Bookmark this subsection"],
    ["/community/p/084dac3f-9dc8-4a5a-ace3-68cb11a7bbf7","Bookmark this article"],
  ]) {
    await Promise.all([page.waitForResponse("**/api/v1/login/session"), page.goto(url)]);
    if (url === "/bukhari") await page.getByRole("button",{name:"Book details",exact:true}).click();
    const mark = page.getByRole("button",{name:label,exact:true}).first();
    await mark.click();
    await expect(mark).toHaveAttribute("aria-pressed","true");
  }
  await page.goto("/bookmarks");
  for (const heading of ["Books","Introductions","Tafsir headings","Articles"])
    await expect(page.locator(".bookmarks-section").filter({has:page.getByRole("heading",{name:heading,exact:true})}).locator("li")).toHaveCount(1);
  const intro = page.locator(".bookmarks-section").filter({has:page.getByRole("heading",{name:"Introductions",exact:true})}).getByRole("link");
  await intro.click();
  await expect(page).toHaveURL(/\/adab\/introduction\/1$/);
  await expect(page.getByRole("button",{name:"Bookmark this introduction"}).first()).toHaveAttribute("aria-pressed","true");
});

test("Quran navigation follows the current Mushaf bookmark", async ({ page }) => {
  const settings = await account(page, { bookmarks: { mushafPage: 42 } });
  await page.goto("/quran");
  const open = page.getByRole("button", { name: "Navigate Quran" });
  const close = page.getByRole("button", { name: "Close Quran navigation" });
  const link = page.getByRole("link", { name: /Go to bookmark/ });
  await open.click();
  await expect(link).toHaveAttribute("href", "/quran/page/42");
  await close.click();
  settings().bookmarks.mushafPage = null;
  const response = page.waitForResponse("**/api/v1/user-settings");
  await open.click();
  await response;
  await expect(link).toHaveCount(0);
  await close.click();
  settings().bookmarks.mushafPage = 7;
  await open.click();
  await expect(link).toContainText("Page 7");
  await link.click();
  await expect(page).toHaveURL("/quran/page/7");
});
