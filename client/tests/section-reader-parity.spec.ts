import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1440]) {
  test(`section language selection follows the reader across both works at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:900});
    await page.goto("/bukhari/1/1");
    const first = page.locator('.chapter-stream article.hadith-record[id="1"]');
    const hideEnglish = () => page.getByRole("button", {name:"Hide English",exact:true}).first();
    await hideEnglish().click();
    await expect(first.locator("section[lang=en]")).toBeHidden();
    await expect(first.locator("section[lang=ar]")).toBeVisible();
    await expect(page.locator(".chapter-introduction section[lang=en]").first()).toBeHidden();
    await expect(page.getByRole("button", {name:"Arabic must remain visible"}).first()).toBeDisabled();
    await first.evaluate(el => el.scrollIntoView({block:"end"}));
    const appended = page.locator('.chapter-stream article.hadith-record[id="2"]');
    await expect(appended).toBeAttached();
    await expect(appended.locator("section[lang=en]")).toBeHidden();
    await expect(appended.locator("section[lang=ar]")).toBeVisible();

    await page.goto("/ibnhisham/1/1");
    await expect(first.locator("section[lang=en]")).toBeHidden();
    await expect(first.locator("section[lang=ar]")).toBeVisible();
    await expect(page.locator('.chapter-stream article.hadith-record[id="2"] section[lang=en]')).toBeHidden();
    await page.reload();
    await expect(first.locator("section[lang=en]")).toBeHidden();
    await page.goto("/yqsirah:1");
    await expect(first.locator("section[lang=en]")).toBeVisible();
    await expect(first.locator("section[lang=ar]")).toHaveCount(0);
    await page.goto("/ibnhisham/1/1");
    await page.getByRole("button", {name:"Show English",exact:true}).first().click();
    await expect(first.locator("section[lang=en]")).toBeVisible();
    await expect(first.locator("section[lang=ar]")).toBeVisible();
  });
}

test("chapter footer actions identify the selected report and its source collections", async ({page}) => {
  for (const alias of ["bukhari","ibnhisham"]) {
    await page.goto("/"+alias+"/1/1");
    const ref = "/"+alias+":1";
    const first = page.locator('.chapter-stream article.hadith-record[id="1"]');
    await expect(first.getByRole("link",{name:"View reflections"})).toHaveAttribute("href",ref+"#comments");
    await expect(first.locator(".hadith-detail-link")).toHaveCount(alias==="bukhari" ? 2 : 0);
    if (alias === "bukhari") {
      const collections = first.locator("section[lang=en] .hadith-card-footer small").filter({hasText:/also in/i}).locator("a");
      expect(await collections.evaluateAll(els=>els.map(el=>el.getAttribute("href")))).toEqual(["/riyad","/ibnrajab50","/nawawi40","/adhkar"]);
      await expect(first.locator("section[lang=en] .hadith-grade").first()).toContainText(/Agreed Upon\s*\(Bukhārī\)/);
    }
    await first.locator(".reading-action-bar").getByLabel(/Share/i).click();
    const dialog = page.getByRole("dialog",{name:"Share",exact:true});
    await expect(dialog.getByRole("button",{name:"Image",exact:true})).toHaveCount(alias === "bukhari" ? 1 : 0);
    await dialog.getByRole("button",{name:"Post",exact:true}).click();
    const composer = page.getByRole("dialog",{name:"Share a Community post"});
    expect(new URL((await composer.locator(".share-source-preview").getAttribute("href"))!).pathname).toBe(ref);
    await composer.getByLabel("Close post editor").click();
    await expect(dialog).toHaveCount(0);
  }
});

test("signed-in Sirah reflections open on the cited passage from another section URL", async ({page}) => {
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { id: "fixture", name: "Reader" } } }));
  await page.addInitScript(() => sessionStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture",token:"fixture"})));
  await page.route("**/api/v1/user-settings", route => route.fulfill({json:{settings:{}}}));
  await page.route("**/api/v1/likes/**", route => route.fulfill({json:{likes:0,liked:false}}));
  await page.route("**/api/v1/comments/**", route => route.fulfill({json:[]}));
  await page.goto("/ibnhisham/1/1");
  const source = page.locator('article.hadith-record[id="1"]');
  const sibling = page.locator('article.hadith-record[id="2"]');
  await source.getByRole("link", {name:"View reflections"}).click();
  await expect(page).toHaveURL(/\/ibnhisham:1#comments$/);
  await expect(source.getByRole("textbox", {name:"Your reflection",exact:true})).toBeVisible();
  await expect(sibling.getByRole("textbox", {name:"Your reflection",exact:true})).toHaveCount(0);
  await page.reload();
  await expect(source.getByRole("textbox", {name:"Your reflection",exact:true})).toBeVisible();
});

test("Riyad displays each virtual membership’s own bilingual author note", async ({page,request}) => {
  const source = await (await request.get("/api/v1/pages/riyad/0.01")).json();
  const noted = source.items.filter((r: {note?:string;note_en?:string}) => r.note || r.note_en);
  expect(noted.map((r: {displayNumber:string;virtualId:number})=>[r.displayNumber,r.virtualId])).toEqual([["3",14330],["10",14343]]);
  await page.goto("/riyad/0.01");
  for (const item of noted) {
    const card = page.locator(`.hadith-record[id="${item.displayNumber}"]`);
    for (const lang of ["en","ar"]) {
      const column = card.locator(`section[lang="${lang}"]`);
      const note = column.locator("aside").filter({hasText:item[lang === "ar" ? "note" : "note_en"]});
      await expect(note).toBeVisible();
      await expect(note).toHaveText(item[lang === "ar" ? "note" : "note_en"]);
    }
    await expect(card.locator(".hadith-detail-link").first()).toHaveAttribute("href","/riyad:"+item.displayNumber);
  }
  for (const neighbor of ["2","11"]) {
    const card = page.locator(`.hadith-record[id="${neighbor}"]`);
    await expect(card.locator(".chapter-virtual-note")).toHaveCount(0);
    for (const item of noted) await expect(card).not.toContainText(item.note_en);
  }
  await page.goto("/riyad/8/2");
  const arabicOnly = page.locator('.hadith-record[id="1004a"]');
  await expect(arabicOnly.locator('aside.chapter-virtual-note[lang="ar"]')).toContainText("أَذِنَ الله");
  await expect(arabicOnly.locator('aside.chapter-virtual-note[lang="en"]')).toHaveCount(0);
});

test("YQ Sirah preserves paired quotation directions and nine independently addressable footnotes", async ({page}) => {
  await page.goto("/yqsirah/1/1");
  const card = page.locator('article.hadith-record[id="1"]');
  const quotes = card.locator("blockquote");
  await expect(quotes).toHaveCount(4);
  expect(await quotes.evaluateAll(els=>els.map(el=>getComputedStyle(el).direction))).toEqual(["rtl","ltr","rtl","ltr"]);
  const links = await quotes.locator("a").evaluateAll(els=>els.map(el=>new URL((el as HTMLAnchorElement).href).pathname));
  expect(links).toEqual(["/quran:94:4","/quran:94:4","/quran:21:107","/quran:21:107"]);
  await expect(card).not.toContainText("<!-- -->");
  const refs = card.locator(".footnote-ref a");
  await expect(refs).toHaveCount(9);
  const notes = card.locator("li.footnote-item");
  await expect(notes).toHaveCount(9);
  for (let n=1;n<=9;n++) {
    const marker = refs.nth(n-1);
    await expect(marker).toHaveText("["+n+"]");
    const target = await marker.getAttribute("href");
    await expect(notes.nth(n-1)).toHaveAttribute("id",target!.slice(1));
    await expect(notes.nth(n-1).locator(".footnote-backref")).toHaveAttribute("href","#"+await marker.getAttribute("id"));
  }
  const first = refs.first(), last = refs.last();
  await first.hover();
  await expect(page.getByRole("tooltip")).toContainText("God willing");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await last.focus();
  await expect(page.getByRole("tooltip")).toContainText("mercy");
  await last.press("Enter");
  await expect(page.locator(":target")).toContainText("Rahma");
  await page.locator(":target .footnote-backref").click();
  await expect(page.locator(":target")).toHaveAttribute("id",(await last.getAttribute("id"))!);
  await page.goto("/yqsirah/1/1#fn-sirah-639428-en-1");
  await expect(card.locator(":target")).toBeInViewport();
  await page.goto("/yqsirah/1/1#fn-hadith-639428-en-7");
  await expect(notes.nth(6)).toBeInViewport();
  await page.goto("/yqsirah/1/1#fnref-hadith-639428-en-3");
  await expect(refs.nth(2)).toBeInViewport();
});

test("section quotes without footnotes and ordinary textual footnotes retain their forms", async ({page}) => {
  await page.goto("/yqsirah/1/5");
  const plain = page.locator('article.hadith-record[id="6"]');
  const arabic = plain.locator("blockquote").filter({hasText:"مَا أَنْتُمَا"});
  const english = plain.locator("blockquote").filter({hasText:"Neither of you is stronger"});
  await expect(arabic).toHaveCSS("direction","rtl");
  await expect(arabic.locator("em")).toContainText("مَا أَنْتُمَا");
  await expect(english).toHaveCSS("direction","ltr");
  await expect(english.getByRole("link")).toHaveAttribute("href",/\/ahmad:3901$/);
  await expect(plain.locator(".footnote-ref, .footnote-item")).toHaveCount(0);
  await expect(plain).not.toContainText("%%");
  expect((await plain.innerText()).split("The Prophet ﷺ frequently rode donkeys").length - 1).toBe(1);
  await page.goto("/bukhari/1/3");
  const hadith = page.locator('article.hadith-record[id="4"]');
  const note = hadith.locator("section[lang=en] footer").filter({hasText:"It was corroborated by"});
  await expect(note).toContainText("ʿAbdullāh b. Yūsuf");
  await expect(note.locator(".footnote-item, .footnote-ref")).toHaveCount(0);
  await expect(page.locator('article.hadith-record[id="3"] .chapter-source-footnote')).toHaveCount(0);
  await page.goto("/riyad/0.02");
  const both = page.locator('article.hadith-record[id="20"] section[lang=en]');
  await expect(both.locator(".chapter-source-footnote")).toContainText("Qatādah said");
  await expect(both.locator(".chapter-virtual-note")).toContainText("And in a narration in Ṣaḥīḥ");
  expect(await both.evaluate(el=>Array.from(el.querySelectorAll(".chapter-source-footnote, .chapter-virtual-note")).map(n=>n.tagName))).toEqual(["FOOTER","ASIDE"]);
});

test("an unlinked Sirah footnote remains a separate footer after the body", async ({page,request}) => {
  const data = await (await request.get("/api/v1/pages/yqsirah/1/1")).json();
  const item = {...data.items[0],body_en:"Body with no note marker.",footnote_en:"Independent textual footnote."};
  await page.route("**/api/v1/pages/yqsirah/1/1", r=>r.fulfill({json:{...data,items:[item]}}));
  await page.goto("/yqsirah");
  await page.getByRole("link",{name:"Start reading"}).click();
  const card = page.locator('article.hadith-record[id="1"] section[lang=en]');
  const body = card.locator(".history-passage-text").first();
  await expect(body).toHaveText(item.body_en);
  await expect(card.locator("footer")).toHaveText(item.footnote_en);
  await expect(card.locator(".footnote-ref, .footnote-item")).toHaveCount(0);
});

for (const [width, route] of [[390, "/yqsirah:1"], [1440, "/yqsirah/1/1"]] as const) {
  test(`episode preview retains the source link and opens YouTube separately at ${width}px`, async ({page, context}) => {
    await page.setViewportSize({width, height: 900});
    const url = "https://www.youtube.com/watch?v=VOUp3ZZ9t3A";
    await context.route(url, request => request.fulfill({body: "Episode destination"}));
    await page.goto(route);
    const card = page.locator('article.hadith-record[id="1"]');
    const previews = card.getByRole("complementary", {name: "Videos"});
    const preview = previews.getByRole("link");
    const citation = card.locator("p a").filter({hasText: "Episode 1: Specialties of Prophet Muhammad ﷺ"});
    await expect(citation).toHaveAttribute("href", url);
    await expect(preview).toHaveAttribute("href", url);
    await expect(preview).toContainText("Episode 1: Specialties of Prophet Muhammad ﷺ");
    await expect(preview).toContainText("YouTube · Watch video");
    await expect(preview.locator("img")).toHaveAttribute("src", "https://i.ytimg.com/vi/VOUp3ZZ9t3A/hqdefault.jpg");
    await expect(card.locator(".footnote-item")).toHaveCount(9);
    expect(await previews.evaluate(el => !!(el.compareDocumentPosition(el.closest("article")!.querySelector(".footnote-item")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    const opened = page.waitForEvent("popup");
    if (width === 390) await preview.click();
    else await preview.press("Enter");
    const popup = await opened;
    await expect(popup).toHaveURL(url);
    await popup.close();
    await expect(page).toHaveURL(new RegExp(route + "$"));
    await card.locator(".footnote-ref a").first().click();
    await expect(page.locator(":target")).toContainText("God willing");
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(route + "$"));
  });
}

test("neighboring Sirah passages preview each linked video and preserve footnote timestamps", async ({page}) => {
  await page.goto("/yqsirah/9/2");
  const body = "https://www.youtube.com/watch?v=nIpG-3Fvk4c";
  const second = "https://www.youtube.com/watch?v=WnQsjVWuiG0";
  const timed = "https://youtu.be/WnQsjVWuiG0?t=185";
  for (const [id, urls] of [["73", [body, timed]], ["74", [body, second]], ["75", [second]]] as const) {
    const card = page.locator(`article.hadith-record[id="${id}"]`);
    const previews = card.getByRole("complementary", {name: "Videos"}).getByRole("link");
    await expect(previews).toHaveCount(urls.length);
    expect(await previews.evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual(urls);
  }
  await expect(page.locator('article[id="73"] .footnotes a').filter({hasText:"https://youtu.be/WnQsjVWuiG0?t=185"})).toHaveAttribute("href", timed);
});

test("each distinct visible video receives a preview with its original provider and destination", async ({page, request}) => {
  const data = await (await request.get("/api/v1/pages/yqsirah/1/1")).json();
  const urls = ["https://www.youtube.com/watch?v=VOUp3ZZ9t3A&t=18", "https://vimeo.com/12345", "https://example.com/lecture.mp4"];
  const body = `[Episode](${urls[0]} "Episode description") and [Repeat](https://youtu.be/VOUp3ZZ9t3A).\n\n${urls[1]}\n\n[Recording](${urls[2]}).\n\n[Related reading](https://example.com/text) and \`https://youtu.be/udjM4dBVicE\`.`;
  const item = {...data.items[0], body_en: body, footnote_en: ""};
  await page.route("**/api/v1/pages/yqsirah/1/1", route => route.fulfill({json:{...data, items:[item]}}));
  await page.goto("/yqsirah");
  await page.getByRole("link", {name:"Start reading"}).click();
  const card = page.locator('article.hadith-record[id="1"]');
  const previews = card.getByRole("complementary", {name:"Videos"}).getByRole("link");
  await expect(previews).toHaveCount(3);
  for (const [index, provider] of ["YouTube", "Vimeo", "Video"].entries()) {
    await expect(previews.nth(index)).toHaveAttribute("href", urls[index]);
    await expect(previews.nth(index)).toContainText(provider + " · Watch video");
  }
  await expect(previews.first()).toContainText("Episode description");
  await expect(card.locator("p a").filter({hasText: urls[1]})).toHaveAttribute("href", urls[1]);
  await expect(card.getByRole("link", {name:"Related reading"})).toHaveAttribute("href", "https://example.com/text");
  await page.goto("/yqsirah:1033");
  const last = page.locator('article.hadith-record[id="1033"]');
  await expect(last).toBeVisible();
  await expect(last.getByRole("complementary", {name:"Videos"})).toHaveCount(0);
});

test("both al-Shamail 238 citations use the reading link color and retain keyboard focus", async ({page}) => {
  await page.goto("/yqsirah/1/5#10");
  const quotes = page.locator('article.hadith-record[id="10"] blockquote');
  const url = "https://hadithunlocked.com/shamail:238";
  for (const [title, direction] of [["الشمائل المحمدية ٢٣٨", "rtl"], ["al-Shamail 238", "ltr"]]) {
    const quote = quotes.filter({has:page.getByRole("link", {name:title, exact:true})});
    const citation = quote.getByRole("link", {name:title, exact:true});
    await expect(quote).toHaveCSS("direction", direction);
    await expect(citation).toHaveAttribute("href", url);
    await expect(citation).toHaveCSS("color", "rgb(24, 93, 150)");
    await expect(citation).toHaveCSS("text-decoration-line", "underline");
    await page.keyboard.press("Tab");
    await citation.focus();
    await expect(citation).toBeFocused();
    await expect(citation).toHaveCSS("outline-style", "solid");
  }
});
