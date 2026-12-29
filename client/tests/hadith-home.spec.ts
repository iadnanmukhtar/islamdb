import { bookPath } from "../../shared/book-path";
import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test("Hadith home shelves, cross-shelf search and history at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.goto("/books?hadith");
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.locator("#offcanvas-topnav").getByRole("link", {name:"Hadith",exact:true}).click();
    const home = page.locator("main.home-library");
    await expect(home).toBeVisible();
    await expect(page.locator(".offcanvas-backdrop")).toHaveCount(0);
    await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
    await expect(page.getByRole("dialog", { name: "Sign in with Google" })).toHaveCount(0);
    const shelf = home.locator(".library-shelf");
    const field = shelf.getByRole("searchbox");
    const covers = shelf.locator(".library-volume");
    const status = shelf.getByRole("status");
    const shelvesResponse = await page.request.get("/api/v1/library/shelves");
    const beginnerCount = (await shelvesResponse.json()).shelves[0].books.length;
    await expect(status).toHaveText("1 / " + beginnerCount);
    await expect(shelf.getByLabel("Previous book")).toBeDisabled();
    await shelf.getByRole("button", {name:"Twelve Books"}).click();
    await covers.first().focus();
    await page.keyboard.press("End");
    await expect(status).toHaveText("14 / 14");
    await expect(shelf.getByLabel("Next book")).toBeDisabled();
    await page.keyboard.press("ArrowLeft");
    await expect(status).toHaveText("13 / 14");
    const center = covers.nth(12);
    const destination = await center.getAttribute("href");
    await center.click();
    await expect(page).toHaveURL(new RegExp(destination + "$"));
    await expect(home).toHaveCount(0);
    await page.goBack({ waitUntil: "domcontentloaded" });
    await expect(status).toHaveText("13 / 14");
    await page.goForward({ waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(new RegExp(destination + "$"));
    await page.goBack({ waitUntil: "domcontentloaded" });
    await expect(status).toHaveText("13 / 14");
    if (width === 390) await shelf.getByLabel("Toggle book search").click();
    await expect(field).toBeVisible();
    const search = shelf.getByRole("search");
    await expect(search).toBeVisible();
    const fieldWidth = await search.evaluate(el => el.getBoundingClientRect().width);
    expect(fieldWidth).toBeGreaterThan(0);
    await field.fill("nawawi");
    await expect(covers).toHaveCount(3);
    await expect(shelf.locator("button[aria-pressed=true]")).toHaveCount(0);
    await field.fill("ibnrajab50");
    await expect(covers).toHaveCount(1);
    await covers.click();
    await expect(page).toHaveURL(/\/ibnrajab50$/);
    await expect(home).toHaveCount(0);
    await page.goBack({ waitUntil: "domcontentloaded" });
    await expect(field).toHaveValue("ibnrajab50");
    await field.fill("zzzzz");
    await expect(covers).toHaveCount(0);
    await expect(shelf).toContainText("No books match your search.");
    await expect.poll(() => search.evaluate(el => el.getBoundingClientRect().width)).toBe(fieldWidth);
    await shelf.getByLabel("Clear book search").click();
    await expect(status).toHaveText("13 / 14");
    await expect(center).toHaveAttribute("data-position","center");
    await shelf.getByRole("button",{name:"Other",exact:true}).click();
    const library = await page.request.get("/api/v1/library/hadith");
    expect(library.ok()).toBe(true);
    type ShelfBook = { type: string; alias: string; href?: string };
    const shelves: { label: string; books: ShelfBook[] }[] = (await library.json()).shelves;
    const other = shelves.find(shelf => shelf.label === "Other")!;
    expect(other.books.length).toBeGreaterThan(0);
    const expectedLinks = other.books.map(book => book.href || bookPath(book.type, book.alias));
    await expect.poll(() => covers.evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual(expectedLinks);
    await expect(status).toHaveCount(0);
    await expect(home.getByRole("link",{name:"Explore the community"})).toHaveAttribute("href","/community");
  });
}

test("a manually selected daily reminder survives reload without forcing focus on the sun icon", async ({page}) => {
  await page.goto("/");
  const dialog = page.locator("#sunnah-dialog");
  await expect(dialog).toBeVisible();
  const ref = dialog.locator(".sunnah-reference a").last();
  const original = await ref.getAttribute("href");
  await dialog.getByLabel("Another reminder").click();
  await expect(ref).not.toHaveAttribute("href", original!);
  const chosen = await ref.getAttribute("href");
  await page.keyboard.press("Escape");
  const opener = page.getByLabel("Open Sunnah of the Day",{exact:true});
  await expect(dialog).toBeHidden();
  await expect(opener).not.toBeFocused();
  await page.reload();
  await expect(opener).toBeVisible();
  await expect(dialog).toBeHidden();
  await opener.click();
  await expect(ref).toHaveAttribute("href", chosen!);
});

test("the browser auto-opens only a changed daily sunnah", async ({page, context, browser, baseURL}) => {
  let id = "100";
  const fixture = async (route: import("@playwright/test").Route) => {
    const day = Math.floor((Date.now() - 5 * 3600000) / 86400000);
    await route.fulfill({json:{day, id, alias:"adhkar", num:id, bookName:"al-Adhkar",
      arabic:"ذكر", english:"A daily reminder.", more:false}});
  };
  await context.route("**/api/v1/sunnah*", fixture);
  await page.goto("/");
  await expect(page.locator("#sunnah-dialog")).toBeVisible();
  const tab = await context.newPage();
  await tab.goto("/quran");
  await expect(tab.locator(".sunnah-trigger")).toBeVisible();
  await expect(tab.locator("#sunnah-dialog")).toBeHidden();

  const restored = await browser.newContext({baseURL, storageState:await context.storageState()});
  try {
    await restored.route("**/api/v1/sunnah*", fixture);
    const visit = await restored.newPage();
    await visit.goto("/");
    await expect(visit.locator(".sunnah-trigger")).toBeVisible();
    await expect(visit.locator("#sunnah-dialog")).toBeHidden();
    id = "200";
    await visit.reload();
    await expect(visit.locator("#sunnah-dialog")).toBeVisible();
    await visit.reload();
    await expect(visit.locator(".sunnah-trigger")).toBeVisible();
    await expect(visit.locator("#sunnah-dialog")).toBeHidden();
  } finally {
    await restored.close();
  }
});

test("Hadith recent posts use the full Quran rail on desktop and follow the reminder on phones", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.setViewportSize({width:1440,height:850});
  await page.goto("/quran");
  const contents = (await page.locator(".quran-toc-rail").boundingBox())!;
  await page.route("**/api/v1/library/articles", route => route.fulfill({json:{
    articles:Array.from({length:25}, (_,i) => ({title:"Recent post " + i, url:"/community/p/" + i})),
  }}));
  await page.goto("/books?hadith");
  await page.locator(".unlocked-brand").click();
  const rail = page.locator(".home-articles-rail");
  const posts = rail.getByRole("navigation", {name:"Latest articles and blog posts"});
  await expect(posts.locator(".home-article")).toHaveCount(25);
  // Wait for the main column to fill before scrolling. Sticky rails stop at the footer.
  await expect(page.locator(".home-reading-heading")).toBeVisible();
  await expect(page.locator(".home-community .community-compose-link")).toBeVisible();
  const box = (await rail.boundingBox())!;
  const community = (await page.locator(".home-community").boundingBox())!;
  expect(box.x).toBeCloseTo(contents.x,0);
  expect(box.width).toBeCloseTo(contents.width,0);
  expect(box.y).toBeCloseTo(community.y,0);
  expect(box.height).toBeGreaterThan(650);
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  await posts.evaluate(el => el.scrollTop = el.scrollHeight);
  expect(await posts.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(rail.getByRole("heading")).toBeInViewport();
  await expect(rail.getByRole("link",{name:"Explore the community"})).toBeInViewport();
  await page.evaluate(() => window.scrollTo({top:100,behavior:"instant"}));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect((await rail.boundingBox())!.y).toBeCloseTo(box.y,0);
  await page.setViewportSize({width:390,height:850});
  const reminder = (await page.locator(".home-reading-layout").boundingBox())!;
  expect((await rail.boundingBox())!.y).toBeGreaterThanOrEqual(reminder.y + reminder.height);
  expect(await posts.evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0);
});

test("empty reminder and article regions retain independent navigation", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.route("**/api/v1/library-reminder", route => route.fulfill({body:"null",contentType:"application/json"}));
  await page.route("**/api/v1/library/articles", async route => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({json:{...data,articles:[]}});
  });
  await page.goto("/books?hadith");
  await page.locator(".unlocked-brand").click();
  const library = await page.request.get("/api/v1/library/shelves");
  await expect(page.locator(".library-volume")).toHaveCount((await library.json()).shelves[0].books.length);
  await expect(page.getByRole("heading",{name:"Hadith Reminder"})).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"From the community"})).toBeVisible();
  await expect(page.locator(".home-articles-list a")).toHaveCount(0);
  await expect(page.getByRole("link",{name:"Explore the community"})).toBeVisible();
});

for (const width of [390, 1440]) {
  test("Hadith and Quran use the same cover selection and clearing behavior at " + width, async ({page}) => {
    await page.setViewportSize({width, height:900});
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
    for (const [path, query] of [["/quran","saheeh"], ["/","nawawi"]]) {
      await page.goto(path);
      const shelf = page.locator(".library-shelf");
      await expect(page.locator(".home-community").filter({hasNot: page.locator(".home-activity-loading")})).toBeVisible();
      const neighbor = shelf.locator(".library-volume").nth(1);
      await expect(neighbor.locator(".library-book-cover .bi")).toHaveCSS("color", "rgb(239, 210, 145)");
      await neighbor.click();
      await expect(neighbor).toHaveAttribute("data-position","center");
      const field = page.getByRole("searchbox",{name:"Search books",exact:true});
      if (width === 390) {
        const toggle = page.getByLabel("Toggle book search");
        await expect(toggle.locator(".bi-funnel")).toBeVisible();
        await toggle.click();
        await expect(field).toBeFocused();
        await expect(page.locator(".library-shelf-tabs")).toBeVisible();
      }
      await field.fill(query);
      await expect(shelf).toHaveAttribute("data-layout","directory");
      await expect(shelf.locator(".library-book-cover .bi").first()).toHaveCSS("color", "rgb(94, 96, 104)");
      await page.getByLabel("Clear book search",{exact:true}).click();
      await expect(neighbor).toHaveAttribute("data-position","center");
      await expect.poll(() => neighbor.evaluate(el => {
        const card = el.getBoundingClientRect();
        const track = el.parentElement!.getBoundingClientRect();
        return Math.abs(card.x + card.width / 2 - track.x - track.width / 2);
      })).toBeLessThan(2);
      await neighbor.click();
      await expect(shelf).toHaveCount(0);
    }
  });
}

test("sparse shelves, partial article metadata and reminder retry", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.route("**/api/v1/library/shelves", route => route.fulfill({ json: {
    shelves: [
      {label:"Beginner Books", books:[]},
      {label:"Twelve Books", books:[{alias:"muslim", name:"صحيح مسلم", type:"hadith"}]},
      {label:"Other", books:[]}
    ]
  }}));
  await page.route("**/api/v1/library/articles", route => route.fulfill({json:{
    articles:[{title:"Article",url:"/community"}]
  }}));
  let first = true;
  await page.route("**/api/v1/library-reminder", route => {
    if (first) {
      first = false;
      return route.fulfill({status:503,json:{error:"Unavailable"}});
    }
    return route.fulfill({json:{remark:2,alias:"quran",num:"1:2",body:"ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ",body_en:"All praise is for Allah, Lord of all worlds."}});
  });
  await page.goto("/books?hadith");
  await page.locator(".unlocked-brand").click();
  await expect(page.getByRole("button",{name:"Beginner Books"})).toHaveCount(0);
  await expect(page.locator(".library-deck-controls")).toContainText("1 / 1");
  await expect(page.getByLabel("Next book")).toBeDisabled();
  await expect(page.getByLabel("Previous book")).toBeDisabled();
  await expect(page.locator(".library-book-title")).toHaveText("muslim");
  await expect(page.locator(".home-article-meta")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText("could not load");
  await page.getByRole("button",{name:"Try again"}).click();
  await expect(page.getByRole("heading",{name:"Ayah Reminder"})).toBeVisible();
  await expect(page.getByRole("link",{name:"Quran 1:2"})).toHaveAttribute("href","/quran:1:2");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", {name:"View translations"}).click();
  const study = page.getByRole("dialog",{name:/^(Translations|Tafsir) of Quran 1:2$/});
  await expect(study.getByRole("button",{name:"Translations",exact:true})).toHaveAttribute("aria-pressed","true");
  await study.getByLabel("Close",{exact:true}).click();
  await page.getByRole("button", {name:"View tafsir"}).click();
  await expect(study.getByRole("button",{name:"Tafsir",exact:true})).toHaveAttribute("aria-pressed","true");
  await study.getByLabel("Close",{exact:true}).click();
  await page.getByRole("button",{name:"Share selected ayah"}).click();
  await page.getByRole("dialog",{name:"Share",exact:true}).getByRole("button",{name:"Image",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Share selected ayah"})).toBeVisible();
});

test("reminder details reuse the reader's grades, narrators and Sharḥ destinations", async ({page,request}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  const response = await request.get("/api/v1/pages/bukhari:2081");
  const record = await response.json();
  await page.goto("/books?hadith");
  await page.route("**/api/v1/library-reminder", route => route.fulfill({json:{
    ...record.item,alias:"bukhari", context:record.context,bookName:record.book.shortName_en,shortName:record.book.shortName
  }}));
  await page.locator(".unlocked-brand").click();
  const detail = page.locator("details").filter({has:page.locator("summary",{hasText:"Hadith details"})});
  await expect(detail).not.toHaveAttribute("open","");
  await detail.locator("summary").first().click();
  await expect(detail.locator("#narrators")).toContainText("Chain of Narrators");
  await expect(detail.locator("#explanations a").first()).toHaveAttribute("href",/^\/sharh\/.*\/bukhari:2081$/);
  await detail.locator("#explanations a").first().click();
  await expect(page).toHaveURL(/\/sharh\/.*\/bukhari:2081$/);
  await page.goBack();
  await expect(detail).toHaveAttribute("open", "");
  await expect(detail.locator("#explanations a").first()).toHaveAttribute("href", /bukhari:2081$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/sharh\/.*\/bukhari:2081$/);
});

test("swiping brings the nearest cover forward before release on both shelves", async ({browser, baseURL}) => {
  const page = await browser.newPage({baseURL, viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try {
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
    const touch = await page.context().newCDPSession(page);
    for (const path of ["/", "/quran"]) {
      await page.goto(path);
      const shelf = page.locator(".library-shelf[data-deck] .library-volumes");
      const covers = shelf.locator(".library-volume");
      await expect(covers.first()).toHaveAttribute("data-position","center");
      await expect(page.locator(".home-community").filter({hasNot: page.locator(".home-activity-loading")})).toBeVisible();
      const bounds = (await shelf.boundingBox())!;
      const start = Math.floor(bounds.x + bounds.width * 0.85);
      const y = Math.floor(bounds.y + 40);
      await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:start,y}]});
      const step = (await covers.first().boundingBox())!.width;
      for (let distance = 15; distance <= step + 15; distance += 15)
        await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:start-distance,y}]});
      await expect(covers.nth(1)).toHaveAttribute("data-position","center");
      await expect(covers.nth(1)).toHaveCSS("z-index","1");
      await expect(covers.nth(1).locator(".library-book-content")).toHaveCSS("transform","none");
      await expect(covers.first().locator(".library-book-title")).toBeHidden();
      await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    }
  } finally {
    await page.close();
  }
});

for (const width of [390, 1440]) {
  test(`homepage reminder links, type, and guest actions at ${width}`, async ({page,request}) => {
    await page.setViewportSize({width,height:900});
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
    const record = await (await request.get("/api/v1/pages/muslim:241a")).json();
    await page.goto("/books?hadith");
    await page.route("**/api/v1/library-reminder", route => route.fulfill({json:{
      ...record.item, alias:"muslim", shortName:record.book.shortName, context:record.context,
      primaryGrades:record.legacyGrades, virtualReferences:record.also
    }}));
    await page.locator(".unlocked-brand").click();
    const card = page.locator(".reminder-record");
    const english = card.locator("section[lang=en]");
    await expect(english.getByRole("link",{name:"muslim:241a",exact:true})).toHaveAttribute("href","/muslim:241a");
    // English passage text is 5/6 of the responsive root font size.
    const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    const fontSize = await english.locator(".prose p").first().evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    expect(fontSize).toBeCloseTo(rem * 5 / 6, 2);
    await expect(english.locator(".reminder-context a").first()).toHaveCSS("color","rgb(44, 155, 229)");
    await expect(english.locator(".reminder-context a").first()).toHaveAttribute("href","/muslim/2/9");
    await expect(english.locator('.reminder-context a[href="/muslim/2"]')).toBeVisible();
    await expect(english.locator(".reminder-context a").last()).toHaveAttribute("href","/muslim");
    await expect(english.getByText("mishkat",{exact:true})).toHaveAttribute("href","/mishkat");
    await expect(card.getByLabel("View reflections")).toHaveAttribute("href","/muslim:241a#comments");
    const info = card.getByRole("link",{name:"View hadith details"});
    await expect(info).toHaveCount(2);
    await expect(info.first()).toHaveAttribute("href","/muslim:241a");
    await expect(info.last()).toHaveAttribute("href","/muslim:241a");
    await card.getByLabel("Hide English").click();
    await expect(info).toHaveCount(0);
    await card.getByLabel("Show English").click();
    if (width === 390) {
      const toolbar = await card.locator(".reading-action-bar").boundingBox();
      const arabic = await card.locator(".passage-columns > section[lang=ar]").boundingBox();
      expect(toolbar!.y + toolbar!.height).toBeLessThanOrEqual(arabic!.y);
    }
    await card.getByLabel("Share",{exact:true}).click();
    await expect(page.getByRole("dialog",{name:"Share",exact:true})).toBeVisible();
    await page.getByRole("dialog",{name:"Share",exact:true}).getByLabel("Close").click();
    for (const name of ["Bookmark this hadith","Add note","Like this hadith","View reflections"]) {
      await card.getByLabel(name,{exact:true}).click();
      await expect(card.getByRole("status")).toContainText("Sign-in required");
      await card.getByLabel("Dismiss").click();
    }
    const disclosure = card.locator("details.discussion-disclosure");
    await disclosure.locator("summary").press("Enter");
    await expect(disclosure).not.toHaveAttribute("open","");
    await expect(card.getByRole("status")).toContainText("Sign-in required");
    await card.getByLabel("Dismiss").click();
    await card.getByLabel("Share",{exact:true}).click();
    await page.getByRole("dialog",{name:"Share",exact:true}).getByLabel("Close").click();
    await info.nth(width === 390 ? 0 : 1).click();
    await expect(page).toHaveURL(/\/muslim:241a$/);
    await expect(page.locator("main .hadith-record").first().getByLabel("View hadith details")).toHaveCount(0);
  });
}

test("signed-in homepage reminder opens a personal note and posts a reflection", async ({page,request}) => {
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { id: "fixture", name: "Reader" } } }));
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen","1");
    sessionStorage.setItem("islamdb-session",JSON.stringify({uid:"fixture",token:"fixture"}));
  });
  const record = await (await request.get("/api/v1/pages/muslim:241a")).json();
  const comments: {id:number;text:string;user:{name:string}}[] = [];
  await page.route("**/api/v1/comments/**", async route => {
    if (route.request().method() === "POST")
      comments.push({id:1,text:route.request().postDataJSON().text,user:{name:"Fixture reader"}});
    await route.fulfill({json:comments});
  });
  await page.route("**/api/v1/study/notes**", route=>route.fulfill({json:{note:{source_key:"item:"+record.item.id,markdown:"Private note",version:1}}}));
  await page.goto("/books?hadith");
  await page.route("**/api/v1/library-reminder",route=>route.fulfill({json:{...record.item,alias:"muslim",shortName:record.book.shortName}}));
  await page.locator(".unlocked-brand").click();
  const card = page.locator(".reminder-record");
  await card.getByLabel("Add note").click();
  await expect(page.getByLabel("Live Markdown note",{exact:true})).toHaveText("Private note");
  await page.getByRole("dialog",{name:"Personal note"}).getByRole("button",{name:"Close",exact:true}).click();
  await card.locator(".discussion-disclosure summary").click();
  await card.getByLabel("Your reflection").fill("Fixture reflection");
  await card.getByRole("button",{name:"Post",exact:true}).click();
  await expect(card.locator(".discussion-feed article")).toContainText("Fixture reflection");
});

test("chapter cards and Sharḥ excerpts open the report they display", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.goto("/muslim/2/9");
  const card = page.locator(".hadith-record").first();
  const reference = await card.locator("[lang=en] .hadith-narrator a").first().getAttribute("href");
  expect(reference).toMatch(/^\/muslim:/);
  const links = card.getByRole("link",{name:"View hadith details"});
  await expect(links).toHaveCount(2);
  await expect(links.last()).toHaveAttribute("href",reference!);
  await links.last().click();
  await expect(page).toHaveURL(url=>url.pathname === reference);
  await page.goto("/sharh/bukhari-ibnhajar/bukhari:1");
  const primary = page.locator("details.passage-parallel");
  await primary.getByLabel("Primary hadith", {exact:true}).click();
  await primary.getByRole("link",{name:"View hadith details"}).click();
  await expect(page).toHaveURL(/\/bukhari:1$/);
  await page.goto("/quran:2:1");
  await expect(page.getByRole("link",{name:"View hadith details"})).toHaveCount(0);
});

test("only Scholarly Grades underlines grader names on the detail page and reminder", async ({page, request}) => {
  const path = "/ibnmajah:4166";
  const record = await (await request.get("/api/v1/pages" + path)).json();
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.route("**/api/v1/library-reminder", route => route.fulfill({json: {
    ...record.item, alias: record.book.alias, shortName: record.book.shortName, context: record.context,
  }}));
  await page.goto(path);
  await page.locator("#similar > details > summary").click();
  for (const context of ["detail", "reminder"]) {
    if (context === "reminder") {
      await page.locator(".unlocked-brand").click();
      await page.locator(".reminder-details > summary").click();
    }
    const cards = context === "detail"
      ? [page.locator(".hadith-source-record"), page.locator(".hadith-similar-record").first()]
      : [page.locator(".reminder-record")];
    for (const card of cards) {
      for (const language of ["en", "ar"]) {
        const grade = card.locator(`section[lang="${language}"] .hadith-grade`).first();
        await expect(grade.locator(".hadith-grader")).toHaveCSS("text-decoration-line", "none");
        await expect(grade.locator(".hadith-grader")).toHaveCSS("color", "rgb(44, 155, 229)");
      }
    }
    const grades = page.locator("#grades");
    for (const selector of ['[lang="en"] .hadith-grader', '[lang="ar"] span.hadith-grader', 'a.hadith-grader']) {
      const name = grades.locator(selector).first();
      await expect(name).toHaveCSS("text-decoration-style", "dotted");
      await expect(name).toHaveCSS("text-decoration-line", "underline");
      await expect(name).toHaveCSS("text-underline-offset", "3px");
    }
    await expect(grades.locator("a.hadith-grader").first()).toHaveAttribute("href", /^https:/);
  }
});

test("Sunnah refreshes at midnight EST and keeps long references inside the phone excerpt", async ({page}) => {
  await page.setViewportSize({width:390, height:844});
  await page.clock.install({time: new Date("2026-12-02T04:59:00Z")});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.route("**/api/v1/sunnah*", async route => {
    const day = await page.evaluate(() => Math.floor((Date.now() - 5 * 3600000) / 86400000));
    await route.fulfill({json: {day, id:String(day), alias:"yawm-laylah", num:String(day),
      bookName:"ʿAmal al-Yawm wa-l-Laylah", arabic:"سُبْحَانَ اللهِ ".repeat(60),
      english:"A long reading for the daily reminder. ".repeat(25), more:false}});
  });
  await page.goto("/quran");
  const dialog = page.getByRole("dialog", {name:"Sunnah of the Day"});
  const reference = dialog.locator(".sunnah-reference a");
  await expect(dialog).toBeVisible();
  const original = await reference.getAttribute("href");
  await expect(dialog.getByRole("button",{name:"Another reminder"})).toHaveCount(0);
  await expect(dialog.locator('[lang="en"] > a')).toHaveText(/…$/);
  expect(await reference.evaluate(a => {
    const row = a.closest(".sunnah-excerpt")!;
    const bounds = row.getBoundingClientRect();
    return bounds.height <= parseFloat(getComputedStyle(row).lineHeight) * 3 + 1 &&
      [...a.getClientRects()].every(rect => rect.left >= bounds.left && rect.right <= bounds.right);
  })).toBe(true);
  await page.clock.fastForward(61000);
  await expect(reference).not.toHaveAttribute("href",original!);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("link",{name:/Browse/}).click();
  await expect(page).toHaveURL(/\/yawm-laylah$/);
  await expect(dialog).toBeHidden();
});

test("an empty Sunnah response leaves the daily trigger hidden", async ({page}) => {
  await page.route("**/api/v1/sunnah*", route => route.fulfill({status:204}));
  const loaded = page.waitForResponse(res => res.url().includes("/api/v1/sunnah"));
  await page.goto("/");
  await loaded;
  await expect(page.locator(".sunnah-trigger")).toBeHidden();
  await expect(page.locator("#sunnah-dialog")).toBeHidden();
});

for (const documentType of ["blank", "srcdoc"] as const) {
  test(`AdSense ${documentType} preview keeps the rendered Hadith library`, async ({ page }) => {
    await page.route("**/adsbygoogle.js*", route =>
      route.fulfill({ contentType: "text/javascript", body: "" }));
    const response = await page.goto("/");
    const html = await response!.text();
    await page.evaluate(({ html, documentType }) => new Promise<void>(resolve => {
      const preview = document.createElement("iframe");
      preview.title = "AdSense preview";
      if (documentType === "srcdoc") {
        preview.onload = () => resolve();
        preview.srcdoc = html;
        document.body.append(preview);
      } else {
        document.body.append(preview);
        const copy = preview.contentDocument!;
        copy.open();
        preview.onload = () => resolve();
        copy.write(html);
        copy.close();
      }
    }), {html, documentType});
    const preview = page.frameLocator('iframe[title="AdSense preview"]');
    await expect(preview.getByRole("heading", { name: "Hadith library" })).toBeVisible();
    await expect(preview.locator("head script[src*='adsbygoogle.js']")).toHaveCount(1);
  });
}

test.describe("AdSense page capture", () => {
  test.use({userAgent: "Mozilla/5.0 (compatible; GoogleAdSenseInfeed) Chrome/158.0.0.0"});

  test("keeps the server-rendered homepage before Google copies it", async ({page}) => {
    await page.route("**/adsbygoogle.js*", route =>
      route.fulfill({contentType: "text/javascript", body: ""}));
    await page.addInitScript(() => localStorage.setItem("islamdb_edit_mode", "0"));
    await page.goto("/", {waitUntil: "load"});
    await expect(page.getByRole("heading", {name: "Hadith library"})).toBeVisible();
    await expect(page.locator("head script[src*='adsbygoogle.js']")).toHaveCount(1);
    // Preference migration runs at reader startup, which should be skipped for capture.
    expect(await page.evaluate(() => localStorage.getItem("islamdb_edit_mode"))).toBe("0");
  });
});
