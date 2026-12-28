import { test, expect } from "@playwright/test";
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() =>
    sessionStorage.setItem("sunnah-seen", "1"),
  );
});
test("Arabic reader, comparison, keyboard turns and offline reload", async ({
  page,
  context,
}) => {
  await page.goto("/quran:2:255");
  await expect(page.locator("h1")).toHaveText("Quran 2:255");
  await expect(page.locator(".reader-passage .arabic")).toContainText("ٱللَّهُ");
  await page.locator(".quran-study-hero").getByRole("button",{name:"View translations"}).click();
  await page.getByRole("dialog").getByRole("link", { name: "Open full page" }).click();
  await expect(page.locator(".quran-translations .ayah-translation-entry").first()).toBeVisible();
  await page.goto("/quran:2:255");
  await expect(page.getByRole("button", { name: "Vowel marks" })).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/2:256$/);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBeTruthy();
  await page.waitForFunction(async () => {
    const d = await indexedDB.databases();
    return d.some((x) => x.name === "islamdb");
  });
  await expect(page.locator(".reader-passage .arabic")).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("h1")).toHaveText("Quran 2:256");
  await expect(page.locator(".reader-passage .arabic")).toBeVisible();
});
test("search from the library on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Search the library", exact: true })
    .click();
  await page.getByRole("dialog").getByRole("searchbox", {name:"Search the library"}).fill("mercy");
  await page.keyboard.press("Enter");
  await expect(page.locator("h1")).toHaveText("Search results for “mercy”");
  await expect(page.locator("article a").first()).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
test("local notebook citation, links and persisted draft", async ({ page }) => {
  await page.goto("/notebook?title=Mercy");
  await page.getByLabel("Live Markdown note").fill("Linked note");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByLabel("Note preview")).toContainText("Linked note");
  await page.goto("/notebook?cite=/quran:2:255");
  await page.getByLabel("Save note").click();
  await expect(page.locator("blockquote")).toContainText("quran:2:255");
  await page.getByLabel("Note preview", {exact:true}).press("Enter");
  await page.getByLabel("Title", { exact: true }).fill("Intentions");
  const source = page.getByLabel("Live Markdown note");
  await source.fill("See [[Mercy]].");
  await page.getByRole("button", { name: "Save note" }).click();
  await page.getByRole("link", { name: "Mercy", exact: true }).click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Mercy");
  await expect(page.getByRole("heading", { name: "Backlinks" })).toBeVisible();
  await page.reload();
  await page.getByLabel("Expand note").click();
  await page.locator(".notebook-note-rail").getByRole("button",{name:"Intentions"}).click();
  await expect(page).toHaveURL(/note_source=general/);
  await page.reload();
  await expect(page.getByRole("button",{name:"Exit full screen"})).toBeVisible();
  await expect(source).toContainText("Mercy");
  await page.getByRole("button",{name:"Exit full screen"}).click();
  await expect(page).toHaveURL(/\/notebook$/);
});
for (const width of [390, 1280]) {
  test("Mudhakkir restores, reveals and grades a printed ayah at "+width, async ({page,context}) => {
    await page.setViewportSize({width,height:850});
    await context.addInitScript(()=>sessionStorage.setItem("islamdb-session",JSON.stringify({uid:"fixture",token:"fixture"})));
    await context.route("**/api/v1/login/session",r=>r.fulfill({json:{user:{uid:"fixture"}}}));
    let grade:any;
    await context.route("**/api/v1/memorization/**",async route=>{
      const path=new URL(route.request().url()).pathname.split("/memorization")[1];
      let result:any;
      switch(path) {
        case "/progress/groups": result={progress:{due_today:1},groups:[]};break;
        case "/review/stats": result={stats:{today:"2026-11-30",activity:[]}};break;
        case "/review/sessions/open": result={sessions:grade?[]:[{session_id:"session",is_active:1,remaining_count:1}]};break;
        case "/review/sessions/active": result={session:{session_id:"session"}};break;
        case "/review/sessions/session/next":result={ayah:{page_number:542,surah_number:58,ayah_number:4}};break;
        case "/ayahs":result={ayahs:[]};break;
        case "/review/active/58/4/reviewed":result={session_id:"session",attempt_token:"issued-token",reviewed_refs:[],session_progress:{queued:1,completed:0}};break;
        case "/ayahs/58/4/reviews":grade=route.request().postDataJSON();result={next_review:{complete:true}};break;
        default:throw Error(path);
      }
      await route.fulfill({json:result});
    });
    await page.goto("/quran/review");
    await page.getByRole("button",{name:"Continue Mudhakkir"}).click();
    await page.getByRole("button",{name:"Regular Review",exact:true}).click();
    await expect(page).toHaveURL(/page\/542\?review=58:4/);
    await page.reload();
    await expect(page.getByText("Previous page",{exact:true})).toBeVisible();
    const answer=page.locator(".mudhakkir-target.concealed");
    await expect(answer.first()).toBeVisible();
    await expect(page.locator('[data-ayah="58:3"].concealed')).toHaveCount(0);
    await expect(page.getByRole("button",{name:"Good",exact:true})).toHaveCount(0);
    await page.getByRole("button",{name:"Reveal",exact:true}).click();
    await expect(answer).toHaveCount(0);
    await page.getByRole("button",{name:"Good",exact:true}).click();
    await expect(page.getByText("You completed this review session.")).toBeVisible();
    expect(grade).toMatchObject({grade:"good",session_id:"session",attempt_token:"issued-token"});
  });
}
test("public Community and article SSR", async ({ request }) => {
  const feed = await request.get("/community");
  expect(feed.ok()).toBeTruthy();
  expect(await feed.text()).toContain("<article");
  const book = await request.get("/bukhari:1");
  expect(await book.text()).toContain("intentions");
  const blog = await request.get("/blog/Iddah%20and%20Mourning");
  expect(blog.status()).toBe(200);
  expect(await blog.text()).toContain("Mourning");
});
test("draft article editor preserves the returned identity and embeds a real citation", async ({
  page,
  context,
}) => {
  await context.addInitScript(()=>sessionStorage.setItem("islamdb-session",JSON.stringify({uid:"fixture",token:"fixture"})));
  let saved: any;
  const calls: string[] = [];
  await context.route("**/api/v1/community/posts**", async (route) => {
    const req = route.request();
    expect(["PUT", "POST"]).toContain(req.method());
    calls.push(req.method());
    saved = { ...req.postDataJSON(), id: 42, version: calls.length };
    await route.fulfill({ json: { post: saved } });
  });
  await page.goto("/community/write");
  await page.getByLabel("Title", { exact: true }).fill("Review draft");
  await page.locator("summary").filter({hasText:"Insert passage"}).click();
  await page.getByLabel("Citation", { exact: true }).fill("bukhari:1");
  await page.getByRole("button", { name: "Insert passage" }).click();
  await expect(page.getByRole("textbox", {name:"Article", exact:true})).toContainText(/intentions/);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status")).toHaveText("Draft saved.");
  await page.getByLabel("Title", { exact: true }).fill("Updated draft");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls).toEqual(["POST", "PUT"]);
  expect(saved.title).toBe("Updated draft");
});
test("notebook retains both local and server versions on conflict", async ({
  page,
  context,
}) => {
  await context.addInitScript(() =>
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    ),
  );
  await context.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { uid: "fixture" } } }));
  let original = "";
  const stored: any[] = [];
  await context.route("**/api/v1/study/notes**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (req.method() === "PUT") {
      const note = req.postDataJSON();
      if (!original) original = note.source_key;
      if (note.source_key === original)
        return route.fulfill({
          status: 409,
          json: { error: "Changed elsewhere" },
        });
      stored.push(note);
      return route.fulfill({ json: { note: { ...note, version: 1 } } });
    }
    if (url.searchParams.has("source"))
      return route.fulfill({
        json: {
          note: {
            source_key: original,
            title: "Server copy",
            markdown: "Other edits",
            version: 2,
          },
        },
      });
    await route.fulfill({ json: { notes: [], hasMore: false } });
  });
  await page.goto("/notebook");
  await page.getByRole("button", { name: /New note/ }).click();
  await page.getByLabel("Title", { exact: true }).fill("Local");
  await page.getByRole("textbox",{name:"Live Markdown note",exact:true}).fill("Local edits");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByRole("alert")).toContainText("Another version exists");
  await page.getByRole("button", { name: "Keep both versions" }).click();
  await page.getByLabel("Expand note").click();
  await expect(page.locator(".notebook-note-rail").first()).toContainText("Server copy");
  await expect.poll(() => stored.length).toBeGreaterThan(0);
  expect(stored[0].markdown).toBe("Local edits");
});

test("Unlocked libraries retain their shelves, branding and navigation", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".unlocked-brand")).toHaveText("Ḥadīth Unlocked");
  await expect(page.locator(".library-deck-controls")).toContainText("1 / 8");
  await page.getByRole("button", { name: "Next book" }).click();
  await expect(page.locator(".library-deck-controls")).toContainText("2 / 8");
  await page.getByLabel("Search books").fill("bukhari");
  await expect(page.locator('.library-volume[href="/bukhari"]')).toBeVisible();
  await expect(page.locator('.library-volume[href="/muslim"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Sunnah of the Day" }).click();
  await expect(page.getByRole("dialog")).toContainText("Sunnah of the Day");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.goto("/quran");
  await expect(page.locator(".unlocked-brand")).toHaveText("Quran Unlocked");
  await expect(page.locator(".library-deck-controls")).toContainText("1 / 11");
});

test("Quran navigation opens the selected surah introduction", async ({ page }) => {
  await page.goto("/quran");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.getByRole("button", { name: "Navigate Quran" }).click();
  await page.getByRole("searchbox", { name: "Search Surah" }).fill("baqarah");
  await expect(
    page.getByRole("dialog").getByRole("link", { name: /^2\. al-Baqarah/ }),
  ).toHaveAttribute("href", /navigate\?ref=2%3A1&mode=study&destination=passage$/);
  const intro = page.getByRole("link", { name: "Introduction to al-Baqarah" });
  await expect(intro).toHaveAttribute("href", "/quran/2/introduction");
  await intro.click();
  await expect(page).toHaveURL("/quran/2/introduction");
});

test("Bukhari contents, expansion, canonical chapter and scrolling in both directions", async ({
  page,
}) => {
  await page.goto("/bukhari");
  const footer = page.locator(".site-footer");
  await expect(footer).toBeVisible();
  const toc = page.locator(".hadith-contents-table");
  await expect(toc.locator("tr")).toHaveCount(97);
  const toggle = toc.getByRole("button", {
    name: "Show sections for chapter 1",
    exact: true,
  });
  await toggle.click();
  await expect(toc.locator('a[href="/bukhari/1/6"]').first()).toBeVisible();
  await toc
    .getByRole("button", { name: "Hide sections for chapter 1", exact: true })
    .click();
  await expect(toc.locator("tr")).toHaveCount(97);
  await page.getByRole("button", { name: "Search chapters" }).click();
  await page
    .getByRole("searchbox", { name: "Search chapters", exact: true })
    .fill("Tawḥīd");
  await expect(page.locator(".hadith-contents-table tr")).toHaveCount(59);
  await page.goto("/bukhari/1");
  await expect(page).toHaveURL(/\/bukhari\/1\/1$/);
  await expect(footer).toBeHidden();
  const second = page.locator('[data-section-url="/bukhari/1/2"]');
  await page
    .locator(".chapter-stream .hadith-record")
    .first()
    .scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 600));
  await expect(second).toBeAttached();
  await expect(footer).toBeHidden();
  await second.evaluate((e) => e.scrollIntoView());
  await expect(page).toHaveURL(/\/1\/2$/);
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/\/1\/1$/);
});
test("history footnote markers resolve to the matching passage and back", async ({
  page,
}) => {
  for (const url of ["/yqsirah:1", "/yqsirah/1"]) {
    await page.goto(url);
    const markers = page.locator(".footnote-ref a");
    await expect(markers.first()).toHaveText("[1]");
    expect(
      await markers.evaluateAll((links) =>
        links.every((a) =>
          document.getElementById((a as HTMLAnchorElement).hash.slice(1)),
        ),
      ),
    ).toBe(true);
    const marker = markers.first(),
      back = await marker.getAttribute("id");
    await marker.hover();
    await expect(page.getByRole("tooltip")).toContainText("God willing");
    await marker.click();
    await expect(page.locator(":target")).toContainText("God willing");
    await page.locator(":target .footnote-backref").first().click();
    await expect(page.locator(":target")).toHaveAttribute("id", back!);
  }
});
test("independent homepage reminder and single hadith language, grades and references", async ({
  page,
}) => {
  await page.goto("/");
  const reminder = page.locator(".home-reading-layout .hadith-record");
  await expect(reminder.locator(".hadith-narrator a").first()).toBeVisible();
  const refreshed = page.waitForResponse(
    (r) => r.url().includes("/library-reminder") && r.ok(),
  );
  await page.getByRole("link", { name: "Show another reminder" }).click();
  await refreshed;
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await page.goto("/bukhari:1");
  const report = page.locator("#reading > .hadith-record");
  await expect(report.locator('[lang="en"] .prose em').first()).toHaveCSS("font-style", "italic");
  await expect(report.locator('[lang="ar"] .prose em').first()).toHaveCSS("font-style", "normal");
  await page
    .locator("#reading > .hadith-record")
    .getByRole("button", { name: "Hide Arabic", exact: true })
    .click();
  await expect(
    page.locator("#reading > .hadith-record section[lang=ar]"),
  ).toHaveCount(0);
  await page
    .locator("#reading > .hadith-record")
    .getByRole("button", { name: "Show Arabic", exact: true })
    .click();
  await expect(
    page.locator("#reading > .hadith-record section[lang=ar]"),
  ).toBeVisible();
  await expect(page.locator("#grades")).toContainText("Agreed Upon");
  await expect(page.locator("#narrators")).toContainText("عمر");
  await expect(page.locator("#also .hadith-parallel-reference")).toHaveCount(4);
  await expect(page.locator("#explanations .reminder-explanation").first()).toBeVisible();
  await page.locator("#similar > details > summary").click();
  await expect(page.locator("#similar a").first()).toBeVisible();
});

test("share card opens with both languages and can export a PNG without publishing", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "canShare", { value: () => false }),
  );
  await page.goto("/bukhari:1");
  await page
    .locator("#reading > .hadith-record")
    .getByRole("button", { name: "Share", exact: true })
    .click();
  await page.getByRole("dialog", {name:"Share",exact:true}).getByRole("button",{name:"Image",exact:true}).click();
  const dialog = page.getByRole("dialog", { name: "Share hadith" });
  await expect(dialog).toContainText("intentions");
  await expect(dialog.locator('[lang="en"] .hadith-share-text em').first()).toHaveCSS("font-style", "italic");
  await expect(dialog.locator('[lang="ar"] .hadith-share-text em').first()).toHaveCSS("font-style", "normal");
  await expect(dialog.locator('[lang="ar"]').first()).toBeVisible();
  await dialog.getByRole("button", { name: "Edit text" }).click();
  await expect(dialog.locator("h2[contenteditable=true]")).toBeVisible();
  const download = page.waitForEvent("download");
  await dialog
    .getByRole("button", { name: "Share image", exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe("bukhari_1.png");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).not.toBeVisible();
});

for (const width of [390, 1440]) {
  test(`Also found in section dividers at ${width}`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    const rows = page.locator("#also .hadith-parallel-reference");
    const heading = page.locator("#explanations > .passage-heading");
    await page.goto("/bukhari:5587");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveCSS("border-bottom-width", "0px");
    await expect(heading).toHaveCSS("border-top-width", "1px");
    await page.goto("/bukhari:1");
    await expect(rows).toHaveCount(4);
    for (const row of await rows.all()) {
      await expect(row).toHaveCSS("border-bottom-width", "1px");
    }
    await expect(heading).toHaveCSS("border-top-width", "1px");
  });

  test(`Hadith source detail evidence and linked collection at ${width}`, async ({page}) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.goto("/bukhari:1");
    const details = page.locator(".hadith-details");
    await expect(details.locator(".reminder-narrator")).toHaveCount(7);
    const related = details.locator("#similar > details");
    if (!(await related.evaluate(el => el.hasAttribute("open")))) await related.locator(":scope > summary").click();
    await expect(details.locator(".hadith-reference-index a")).toHaveCount(31, {timeout:15000});
    const explanation = details.locator(".reminder-explanation").first();
    const fullLink = explanation.getByRole("link", {name: /^Read full explanation/});
    const title = explanation.locator("header a[lang=en]");
    await expect(fullLink).toHaveAttribute("href", (await title.getAttribute("href"))!);
    const [iconBox, titleBox] = await explanation.evaluate(el =>
      [".reminder-explanation-link i", "header a[lang=en]"].map(selector =>
        el.querySelector(selector)!.getBoundingClientRect().toJSON()));
    expect(iconBox.x + iconBox.width).toBeLessThanOrEqual(titleBox.x);
    expect(iconBox.y + iconBox.height / 2).toBeGreaterThan(titleBox.y);
    expect(iconBox.y + iconBox.height / 2).toBeLessThan(titleBox.y + titleBox.height);
    await expect(details.locator(".reminder-explanation")).toHaveCount(1);
    await expect(explanation.getByRole("button", {name:"Read more"})).toHaveAttribute("aria-expanded", "false");
    await expect(details.locator(".book-switch-summary")).toContainText("Ibn Daqiq al-Id");
    await expect(details.locator('#also a[href="/ibnrajab50/1/1"]').first()).toBeVisible();
    await expect(details.locator('#also a[href="/ibnrajab50/1"]').first()).toBeVisible();
    const parallel = details.getByRole("link", {name:"ibnrajab50:11",exact:true});
    await expect(parallel).toHaveAttribute("href", "/ibnrajab50/1/1#11");
    await parallel.click();
    await expect(page.locator('[id="11"].hadith-record')).toContainText("ibnrajab50:11");
    await page.goBack();
    await expect(details.locator("#explanations .book-switch-summary")).toBeVisible();
    if (!(await related.evaluate(el => el.hasAttribute("open")))) await related.locator(":scope > summary").click();
    await expect(details.locator(".hadith-reference-index a")).toHaveCount(31, {timeout:15000});
    await page.goto("/bukhari:41");
    await expect(details.locator("#narrators")).toHaveCount(0);
    await details.locator("#definitions summary").first().click();
    await expect(details.locator("#definitions details[open] p").first()).toBeVisible();
  });
}

test("Hadith source detail uses the displayed reference and source ID for signed-in actions", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture",token:"fixture"}));
  });
  await page.route("**/api/v1/user-settings", route => route.fulfill({json:{settings:{}}}));
  await page.route("**/api/v1/likes/**", route => route.fulfill({json:{likes:0,liked:false}}));
  await page.route("**/api/v1/comments/**", route => route.fulfill({json:[]}));
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { uid: "fixture" } } }));
  await page.route("**/api/v1/study/notes?source=item%3A237122&context=1", route => route.fulfill({json:{note:{markdown:"Source note",version:1}}}));
  await page.goto("/ibnrajab50:11");
  const card = page.locator(".hadith-source-record");
  await expect(card).toContainText("(ibnrajab50:11)");
  await expect(card.locator(".reading-actions").first()).not.toHaveAttribute("data-guest", "");
  await card.getByLabel("Add note").click();
  await expect(page.getByLabel("Live Markdown note",{exact:true})).toHaveText("Source note");
  await page.getByRole("dialog",{name:"Personal note"}).getByRole("button",{name:"Close",exact:true}).click();
  await card.locator("#comments > summary").click();
  await expect(card.getByLabel("Your reflection")).toBeVisible();
});

test("Hadith source detail explanation actions use the explanation's own reference", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.goto("/bukhari:1");
  const actions = page.locator("#explanations .hadith-explanation-actions").first();
  await actions.scrollIntoViewIfNeeded();
  for (const label of ["Bookmark this item","Add note","Like this item","View reflections"]) {
    await actions.getByLabel(label,{exact:true}).click();
    await expect(actions.getByRole("status")).toContainText("sign in");
    await actions.getByLabel("Dismiss").click();
  }
  await actions.getByLabel("Share this item").click();
  const share = page.getByRole("dialog",{name:"Share",exact:true});
  await expect(share).toContainText("Sharḥ al-Arbaʿīn");
  await share.getByRole("button",{name:"Post",exact:true}).click();
  const composer = page.getByRole("dialog",{name:"Share a Community post"});
  await expect(composer.locator(".share-source-preview")).toHaveAttribute("href",/\/sharh\/arbain-ibndaqiq\/bukhari:1#note-sharh-87429$/);
  await expect(composer.getByRole("textbox",{name:"Post text"})).toHaveText("");
  await composer.getByLabel("Close post editor").click();
});

test("signed-in explanation bookmark, note and reflection stay attached to the Sharḥ entry", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen","1");
    sessionStorage.setItem("islamdb-session",JSON.stringify({uid:"fixture",token:"fixture"}));
  });
  await page.route("**/api/v1/content-items/bookmarks",route=>route.fulfill({json:{items:[]}}));
  let saved = false;
  await page.route("**/api/v1/content-items/86/bookmark",route=>{
    saved = route.request().postDataJSON().enabled;
    return route.fulfill({json:{saved:true}});
  });
  await page.route("**/api/v1/likes/**",route=>route.fulfill({json:{liked:false,likes:0}}));
  await page.route("**/api/v1/user-settings",route=>route.fulfill({json:{settings:{}}}));
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { uid: "fixture" } } }));
  await page.route("**/api/v1/study/notes?source=sharh%3A87429&context=1",route=>route.fulfill({json:{note:{markdown:"Explanation note",version:1}}}));
  await page.route("**/api/v1/comments/86?type=content",route=>route.fulfill({json:[]}));
  await page.goto("/bukhari:1");
  const footer = page.locator(".hadith-explanation-actions").first();
  await footer.scrollIntoViewIfNeeded();
  const bookmarkIcon = footer.getByLabel("Bookmark this item").locator("i");
  const mask = () => bookmarkIcon.evaluate(el => getComputedStyle(el, "::before").maskImage);
  const outline = await mask();
  expect(outline).toContain("svg");
  await footer.getByLabel("Bookmark this item").click();
  await expect(footer.getByLabel("Bookmark this item")).toHaveAttribute("aria-pressed","true");
  expect(await mask()).toContain("svg");
  expect(await mask()).not.toBe(outline);
  expect(saved).toBe(true);
  await footer.getByLabel("Add note").click();
  await expect(page.getByLabel("Live Markdown note",{exact:true})).toHaveText("Explanation note");
  await page.getByRole("dialog",{name:"Personal note"}).getByRole("button",{name:"Close",exact:true}).click();
  await footer.getByLabel("View reflections").click();
  await expect(footer.getByLabel("Your reflection")).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`Hadith source detail typography, disclosures and related reports at ${width}`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
    await page.goto("/bukhari:41");
    const arSize = width === 390 ? 21.6667 : 23.4;
    const termSize = width === 390 ? 17.5 : 18.9;
    const definition = page.locator("#definitions details").first();
    const term = definition.locator("summary");
    await expect(definition).not.toHaveAttribute("open","");
    await expect(definition).toHaveCSS("border-top-width","1px");
    await expect(term).toHaveCSS("font-family","Kitab, serif");
    await expect(term).toHaveCSS("font-size",termSize+"px");
    await term.press("Enter");
    await expect(definition).toHaveAttribute("open","");
    await expect(definition.locator("h4")).toHaveCount(2);
    await expect(definition.locator("h4").first()).toContainText("النهاية");
    await expect(definition.locator("article + article")).toHaveCSS("border-top-width","1px");
    await expect(definition.locator("article p").first()).toHaveCSS("font-size",termSize+"px");
    await term.press("Space");
    await expect(definition).not.toHaveAttribute("open","");
    await expect(page.locator("#explanations header [lang=ar]").first()).toHaveCSS("font-size",arSize+"px");
    const rail = page.locator("main.detail > aside");
    if (width === 1440) {
      await expect(rail.locator(".book-heading-kicker")).toHaveCSS("font-size","14px");
      await expect(rail.locator(".book-heading-kicker")).toHaveCSS("text-transform","uppercase");
      await expect(rail.getByRole("link",{name:/Īmān/})).toHaveCSS("font-weight","600");
      const link = rail.getByRole("link",{name:/Similar Hadiths/});
      await expect(link.locator(".badge")).toHaveCount(0);
      await link.click();
      await expect(link).toHaveAttribute("aria-current","location");
    } else {
      await expect(rail).toBeHidden();
    }
    await page.locator("#similar > details > summary").click();
    const related = page.locator("#similar .hadith-record").first();
    await expect(related.locator(".reading-action-bar")).toHaveCount(0);
    const main = page.locator(".hadith-source-record");
    const actions = main.locator("section[lang=en] .reading-action-bar");
    const note = actions.getByLabel("Add note");
    const englishEye = main.locator(".language-column-toggle[dir=ltr]");
    for (const control of [note, englishEye]) {
      await expect(control.locator(".bi")).toHaveCSS("color", "rgb(94, 96, 104)");
      await control.hover();
      await expect(control).toHaveCSS("background-color", "rgb(234, 234, 245)");
    }
    await expect(englishEye.locator(".language-column-letter")).toHaveCSS("color", "rgb(94, 96, 104)");
    await expect(actions.getByLabel("Bookmark this hadith")).toHaveCSS("height", "44px");
    const bookmarkGlyph = actions.getByLabel("Bookmark this hadith").locator(".bi");
    const glyphSize = await bookmarkGlyph.evaluate(e => getComputedStyle(e).fontSize);
    await expect(actions.getByLabel("Share", {exact:true}).locator(".bi")).toHaveCSS("font-size", glyphSize);
    const last = page.locator("#similar .hadith-record").last();
    for (const card of [main, related, last]) {
      const controls = card.locator(".passage-language-controls");
      const gap = await controls.evaluate(e => {
        const next = e.nextElementSibling!;
        return next.getBoundingClientRect().top - e.getBoundingClientRect().bottom;
      });
      expect(gap).toBeCloseTo(width === 390 ? 23.33 : 25.2, 1);
    }
    const toggle = related.getByRole("button", {name: "Hide English"});
    const arabicToggle = related.getByRole("button", {name: "Hide Arabic"});
    await expect(toggle).toHaveText("A");
    await expect(arabicToggle).toHaveText("ض");
    for (const [button, edge] of [[toggle, "left"], [arabicToggle, "right"]] as const) {
      const inset = await button.evaluate((el, side) => {
        const mark = el.querySelector(".language-column-letter")!.getBoundingClientRect();
        return Math.abs(mark[side] - el.parentElement!.getBoundingClientRect()[side]);
      }, edge);
      expect(inset).toBeLessThan(1);
    }
    await expect(toggle).toHaveCSS("font-size", "20px");
    await expect(toggle).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(toggle).toHaveCSS("border-top-width", "0px");
    await expect(toggle).toHaveCSS("width", "44px");
    await toggle.press("Enter");
    await expect(related.locator("section[lang=en]")).toHaveCount(0);
    await expect(main.getByRole("button", {name: "Hide English"})).toBeVisible();
    await expect(last.getByRole("button", {name: "Hide English"})).toBeVisible();
    await related.getByRole("button", {name: "Hide Arabic"}).click();
    await expect(related.locator("section[lang=en]")).toBeVisible();
    await expect(related.locator("section[lang=ar]")).toHaveCount(0);
    await related.getByRole("button", {name: "Show Arabic"}).click();
    await expect(related.locator(".bi-reception-2")).toBeVisible();
    await expect(related.locator("[lang=en] .prose p").first()).toHaveCSS("font-size","15px");
    await expect(related.locator("[lang=en] .prose p").first()).toHaveCSS("text-indent","30px");
    await expect(related.locator("[lang=ar] .prose p").first()).toHaveCSS("font-size",arSize+"px");
    await expect(related.locator(".hadith-classification").first()).toHaveCSS("font-weight","700");
    const info = related.getByLabel("View hadith details");
    await expect(info).toHaveCount(1);
    await info.click();
    await expect(page).toHaveURL(/\/nasai:4998$/);
    await page.goBack();
    await expect(related).toContainText("nasai:4998");
    await page.goForward();
    await expect(page).toHaveURL(/\/nasai:4998$/);
  });
}

test("a history chapter opening continues into its first section without repeating its opening passage", async ({
  page,
}) => {
  await page.goto("/ibnhisham/10");
  const opening = page.locator('[data-section-url="/ibnhisham/10"]');
  await expect(opening.locator(".hadith-record")).toHaveCount(1);
  await expect(
    opening.locator('.hadith-record a[href="/ibnhisham:275"]').first(),
  ).toBeVisible();
  await opening
    .locator(".hadith-record")
    .last()
    .evaluate((el) => el.scrollIntoView({ block: "end" }));
  const section = page.locator('[data-section-url="/ibnhisham/10/1"]');
  await expect(
    section.locator('.hadith-record a[href="/ibnhisham:276"]').first(),
  ).toBeAttached();
  await section.evaluate((el) => el.scrollIntoView());
  await expect(page).toHaveURL(/\/ibnhisham\/10\/1$/);
  await expect(page.locator(".chapter-stream")).toHaveAttribute(
    "data-active-previous",
    "/ibnhisham/10",
  );
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/\/ibnhisham\/10$/);
  await expect(opening.locator(".hadith-record")).toHaveCount(1);
});

test("paginated sections expose every report once and link later subheadings to their page", async ({
  page,
}) => {
  await page.goto("/bukhari/65/2/1");
  await expect(page).toHaveURL(/\/bukhari\/65\/2$/);
  const first = page.locator('[data-section-url="/bukhari/65/2"]');
  await expect(first.locator(".hadith-record")).toHaveCount(50);
  const lastSubheading = page
    .locator('.chapter-rail-subheading[href^="/bukhari/65/2?o=50#"]')
    .last();
  await lastSubheading.click();
  await expect(page).toHaveURL(/\/bukhari\/65\/2\?o=50#heading-\d+$/);
  const heading = page.locator(new URL(page.url()).hash);
  await expect(heading).toBeInViewport();
  const last = page.locator('[data-section-url="/bukhari/65/2?o=50"]');
  await expect(last.locator(".hadith-record")).toHaveCount(17);
  await expect(last.locator(".hadith-record").last()).toHaveAttribute(
    "id",
    "4546",
  );
  await page.goBack();
  await expect(first.locator(".hadith-record")).toHaveCount(50);
});

test("scrolling upward stops at the opening section", async ({
  page,
}) => {
  await page.goto("/history/2/2");
  const current = page.locator('[data-section-url="/history/2/2"]');
  await expect(current.locator(".hadith-record").first()).toHaveAttribute(
    "id",
    "633",
  );
  await expect(page.locator(".chapter-stream")).toHaveAttribute(
    "data-active-previous",
    "/history/2/1",
  );
  await current.locator("h2").first().hover();
  await page.mouse.wheel(0, -400);
  const previous = page.locator('[data-section-url="/history/2/1?o=200"]');
  await page.waitForLoadState("networkidle");
  await expect(previous).toHaveCount(0);
  await expect(current.locator(".hadith-record").first()).toHaveAttribute(
    "id",
    "633",
  );
  await expect(page.locator('[data-section-url="/history/2/1"]')).toHaveCount(
    0,
  );
});

test("a hadith chapter with nested-only opening sections keeps chapter pagination", async ({
  page,
}) => {
  await page.goto("/bukhari/65?o=50");
  const chunk = page.locator('[data-section-url="/bukhari/65?o=50"]');
  await expect(chunk.locator(".hadith-record")).toHaveCount(50);
  await expect(chunk.locator(".chapter-heading-block").first()).toContainText(
    "Tafsir",
  );
  await expect(
    chunk
      .locator(".chapter-heading-block")
      .filter({ hasText: "Surat al-Baqarah" })
      .first(),
  ).toBeAttached();
  await expect(page.locator(".chapter-stream")).toHaveAttribute(
    "data-active-previous",
    "/bukhari/65?o=0",
  );
  await expect(page.locator(".chapter-stream")).toHaveAttribute(
    "data-active-next",
    "/bukhari/65?o=100",
  );
});

test("a delayed chapter rail leaves the new reading page available", async ({
  page,
}) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started = false;
  await page.route("**/reader/hadith/nawawi40/outline/2", async (route) => {
    started = true;
    await pending;
    await route.continue();
  });
  try {
    await page.goto("/nawawi40/1");
    const first = page.locator('[data-section-url="/nawawi40/1"]');
    await first
      .locator(".hadith-record")
      .last()
      .evaluate((el) => el.scrollIntoView({ block: "end" }));
    const next = page.locator('[data-section-url="/nawawi40/2"]');
    await next.waitFor();
    await next.evaluate((el) => el.scrollIntoView());
    await expect.poll(() => started).toBe(true);
    await expect(page).toHaveURL(/\/nawawi40\/2$/);
    await expect(next.locator(".hadith-record").first()).toBeVisible();
  } finally {
    release();
  }
  await expect(
    page.locator('.chapter-rail a[aria-current="location"]'),
  ).toHaveAttribute("href", "/nawawi40/2");
});

test("an explicit page size follows the reader across offset aliases and section boundaries", async ({ request }) => {
  for (const query of ["o=2&limit=2", "offset=2&limit=2"]) {
    const page = await (await request.get("/api/v1/pages/history/2/2?" + query)).json();
    expect(page.items.map((item: {num: string}) => item.num)).toEqual(["635", "636"]);
    expect(page.previous).toBe("/history/2/2?o=0&limit=2");
    expect(page.next).toBe("/history/2/2?o=4&limit=2");
    const next = await (await request.get("/api/v1/pages" + page.next)).json();
    expect(next.items.map((item: {num: string}) => item.num)).toEqual(["637", "638"]);
  }
  const opening = await (await request.get("/api/v1/pages/history/2/2?limit=2")).json();
  expect(opening.previous).toBe("/history/2/1?limit=2");
  const previous = await (await request.get("/api/v1/pages" + opening.previousStream)).json();
  expect(previous.items.at(-1).num).toBe("632");
  expect(previous.next).toBe("/history/2/2?limit=2");
});

test("the detail switcher shows the selected author's languages and follows direct explanation links", async ({page}) => {
  await page.goto("/bukhari:1#explanations");
  const panel = page.locator("#explanations");
  await panel.getByRole("button", {name:"Hide English"}).click();
  await expect(panel.locator(".hadith-explanation-columns > [lang=en]")).toHaveCount(0);
  await expect(panel.locator(".hadith-explanation-columns > [lang=ar]")).toBeVisible();
  await panel.getByRole("button", {name:"Show English"}).press("Enter");
  await expect(panel.locator(".hadith-explanation-columns > [lang=en]")).toBeVisible();
  await panel.locator("summary.book-switch-summary").click();
  await panel.getByRole("link", {name:/Ibn Uthaymin/}).click();
  await expect(page.locator("#note-sharh-85891")).toBeVisible();
  await expect(panel.locator(".language-column-toggle")).toHaveCount(0);
  await page.goto("/bukhari:1#note-sharh-87563");
  await expect(panel.locator(".book-switch-summary")).toContainText("Ibn Rajab");
  await expect(page.locator("#note-sharh-87563")).toBeVisible();
});

test("shared report URLs defer similar cards in the server-rendered page", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    for (const path of ["/ahmad%3A14484", "/ahmad:14484?similar=defer", "/ahmad:14484?similar=full&similar=defer"]) {
      await page.goto(path);
      const section = page.locator("#similar");
      await expect(section.locator(":scope > details")).toHaveJSProperty("open", false);
      await expect(section.locator(".hadith-similar-record")).toHaveCount(0);
    }
  } finally {
    await context.close();
  }
});

test("inline similar cards stay collapsed and can be reopened without a lookup", async ({page, request}) => {
  const report = await (await request.get("/api/v1/pages/ahmad:14484")).json();
  expect(report.similar.length).toBeGreaterThan(0);
  expect(report.similarPath).toBeUndefined();
  let inlineResponses = 0, lookups = 0;
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.route("**/api/v1/pages/ahmad:14484?*", route => {
    inlineResponses++;
    return route.fulfill({json: report});
  });
  page.on("request", request => {
    if (request.url().includes("/reader/hadith/ahmad/similar/14484")) lookups++;
  });
  await page.goto(report.previous);
  await page.locator("a[data-reader-next]").click();
  const section = page.locator("#similar");
  const toggle = section.locator(":scope > details > summary");
  const cards = section.locator(".hadith-similar-record");
  await expect(page).toHaveURL(/ahmad:14484$/);
  await expect.poll(() => inlineResponses).toBeGreaterThan(0);
  await expect(toggle).toHaveAttribute("aria-disabled", "false");
  await expect(section.locator(":scope > details")).toHaveJSProperty("open", false);
  await expect(cards).toHaveCount(0);
  for (const count of [report.similar.length, 0, report.similar.length]) {
    await toggle.click();
    await expect(cards).toHaveCount(count);
  }
  expect(lookups).toBe(0);
});

for (const width of [390, 1280]) {
  test(`expanding Similar Hadiths stays in place at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:800});
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/reader/hadith/bukhari/similar/1", async route => {
      await gate;
      await route.continue();
    });
    await page.goto("/bukhari:1");
    const section = page.locator("#similar");
    const button = section.locator(":scope > details > summary");
    const cards = section.locator(".hadith-similar-record");
    await expect(button).toHaveAttribute("aria-disabled", "false");
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await button.scrollIntoViewIfNeeded();
    const buttonTop = () => button.evaluate(el => el.getBoundingClientRect().top);
    const start = await buttonTop();
    try {
      await button.click();
      await expect(section.getByRole("status")).toContainText("Loading similar hadiths");
      expect(Math.abs(await buttonTop() - start)).toBeLessThan(2);
    } finally { release(); }
    await expect(cards.first()).toBeVisible();
    expect(Math.abs(await buttonTop() - start)).toBeLessThan(2);
    await button.click();
    await expect(cards).toHaveCount(0);
    expect(Math.abs(await buttonTop() - start)).toBeLessThan(2);
  });
}

test("similar hadiths load on selection, retry a failure and reuse the opened report", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  let requests = 0;
  await page.route("**/reader/hadith/ahmad/similar/14484", route => {
    requests++;
    return requests === 1 ? route.fulfill({status:503, json:{error:"Unavailable"}}) : route.continue();
  });
  await page.goto("/ahmad:14484");
  const section = page.locator("#similar");
  const button = section.locator(":scope > details > summary");
  await expect(button).toHaveAttribute("aria-disabled", "false");
  await expect(section.locator(":scope > details")).toHaveJSProperty("open", false);
  await expect(section.locator(".hadith-similar-record")).toHaveCount(0);
  expect(requests).toBe(0);
  await button.press("Enter");
  await section.getByRole("button", {name:"Retry"}).click();
  await expect(section.locator(".hadith-similar-record").first()).toBeVisible();
  await button.click();
  await expect(section.locator(".hadith-similar-record")).toHaveCount(0);
  await button.click();
  await expect(section.locator(".hadith-similar-record").first()).toBeVisible();
  expect(requests).toBe(2);
});

test("Quran Study scrolling appends passages and stops at the original passage", async ({ page }) => {
  await page.goto("/quran/2/2");
  const passages = page.locator(".quran-study-passage");
  const previous = page.locator(".reading-dock [rel=prev]");
  await expect(previous).toHaveAttribute("href", "/quran/2/1");
  await page.mouse.wheel(0, -500);
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await expect(passages.nth(1)).toHaveAttribute("data-passage-url", "/quran/2/3");
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await expect(page).toHaveURL("/quran/2/2");
  await expect(passages.first()).toHaveAttribute("data-passage-url", "/quran/2/2");
  await previous.click();
  await expect(page).toHaveURL("/quran/2/1");
});

test("Mutashabihat counts words past pause signs and opens the reordered match", async ({ page }) => {
  await page.goto("/quran:2:264");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.getByRole("tab", { name: /Mutashabihat/ }).click();
  const card = page.locator(".quran-related-phrase").filter({ hasText: "مِّمَّا كَسَبُوا۟" });
  await expect(card.locator(".quran-related-phrase-text")).toHaveText("لَّا يَقْدِرُونَ عَلَىٰ شَىْءٍ مِّمَّا كَسَبُوا۟");
  await card.locator("summary").click();
  await expect(card.getByRole("link", { name: "Quran 14:18" })).toBeVisible();
});

test("Similar ayat includes the reviewed reverse link", async ({ page }) => {
  await page.goto("/quran:43:3");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  await page.getByRole("tab", { name: /^Similar\s*\d*$/ }).click();
  await expect(page.locator(".ayah-tabs").getByRole("link", { name: "Quran 12:2" })).toBeVisible();
});
