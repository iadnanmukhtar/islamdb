import { expectPageTurn } from "./page-turn";
import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";

const desktop = {width:1240, height:916};
const phone = {width:390, height:844};
test.use({viewport:desktop});

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

async function open(page: Page, path: string) {
  await page.goto("/epub/" + path, {waitUntil:"domcontentloaded"});
  await page.locator('.epub-spread[aria-busy="false"]').waitFor({timeout:25000});
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
  });
  const spread = await page.locator(".epub-spread").boundingBox();
  const dock = await page.locator(".reading-dock").boundingBox();
  expect(spread!.y + spread!.height).toBeLessThan(dock!.y);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
}

test("a missing chapter exits full screen and Retry reopens it at the same position", async ({page}) => {
  const incomplete = new JSZip();
  incomplete.file("book/nav.xhtml", '<nav><a href="details.xhtml" data-items="details">Book details</a><a href="1.xhtml" data-items="entry-1">Chapter</a></nav>');
  incomplete.file("book/details.xhtml", '<article id="details"><h1>Bukhari</h1></article>');
  const body = await incomplete.generateAsync({type:"nodebuffer"});
  await page.route("**/books/bukhari/download.epub", r => r.fulfill({body}), {times:1});
  await open(page, "bukhari");
  await page.getByRole("button", {name:"Enter full screen"}).click();
  await page.locator(".reading-dock [rel=next]").click();
  await expect(page.getByRole("alert")).toContainText("Unable to open");
  await expect(page.locator(".ux-masthead")).toBeVisible();
  await page.getByRole("button", {name:"Retry",exact:true}).click();
  await expect(page.locator(".epub-folio").first()).toHaveText(/Bukhari 1$/, {timeout:20000});
});

test("full screen uses one top row and keeps the current spread on native exit", async ({page}) => {
  await open(page, "bukhari?page=14");
  const spread = page.locator(".epub-reader > .epub-spread");
  const oldHeight = (await spread.boundingBox())!.height;
  const enter = page.getByRole("button", {name:"Enter full screen"});
  await enter.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true);
  await expect(page.locator(".ux-masthead")).toBeHidden();
  await expect(page.locator(".ux-footer")).toBeHidden();
  const book = (await spread.boundingBox())!;
  expect(book.height).toBeGreaterThan(oldHeight);
  const dock = page.getByRole("navigation", {name:"Reading controls"});
  await expect(dock.locator("a:visible,button:visible")).toHaveCount(3);
  for (const control of [dock, page.locator(".epub-toolbar")]) {
    const box = (await control.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(book.y);
  }
  await dock.getByRole("link", {name:"Next page"}).click();
  const folio = spread.locator(".epub-folio").first();
  await expect(folio).toHaveText(/Bukhari 15$/);
  await page.evaluate(() => document.exitFullscreen());
  await expect(enter).toBeFocused();
  await expect(page.locator(".ux-masthead")).toBeVisible();
  await expect(folio).toHaveText(/Bukhari 15$/);
  await expect.poll(async () => (await spread.boundingBox())!.height).toBe(oldHeight);
});

test("full-screen fallback keeps the text in view and lets Aa and Contents handle Escape first", async ({page}) => {
  await page.setViewportSize(phone);
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = async () => { throw new Error("Fullscreen unavailable"); };
  });
  await open(page, "en-saheeh-intl?page=17&leaf=3");
  const original = page.url();
  const enter = page.getByRole("button", {name:"Enter full screen"});
  await enter.click();
  await expect(page.locator(".ux-masthead")).toBeHidden();
  await expect(page.locator(".epub-scroll")).toBeVisible();
  await page.getByRole("button", {name:"Book text size"}).click();
  const slider = page.getByRole("slider", {name:"Book text size"});
  await expect(slider).toBeFocused();
  expect((await slider.boundingBox())!.y).toBeLessThan(phone.height / 2);
  await slider.press("Escape");
  await expect(slider).toBeHidden();
  await page.getByRole("button", {name:"Contents", exact:true}).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", {name:"Contents"})).toBeHidden();
  await expect(page.getByRole("button", {name:"Exit full screen"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(enter).toBeFocused();
  await expect(page).toHaveURL(original);
});

test("the title page opens and the hadith spread uses only visible links and the shared dock", async ({page}) => {
  await open(page, "bukhari");
  await expect(page.locator(".epub-title-page h1")).toContainText("Bukhari");
  await expect(page.locator(".epub-credits")).toContainText("Author");
  await open(page, "bukhari?page=14");
  const folios = page.locator(".epub-folio");
  await expect(folios).toHaveText([/Bukhari 13$/, /Bukhari 14$/]);
  await page.locator(".epub-sheet-tools button").first().focus();
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toHaveText("Hadith 13");
  await page.keyboard.press("ArrowRight");
  await expect(folios.first()).toHaveText(/Bukhari 15$/);
  await page.locator(".reading-dock [rel=prev]").click();
  await expect(folios.first()).toHaveText(/Bukhari 13$/);
  await page.setViewportSize({width:1280,height:600});
  await expect(folios.last()).toHaveText(/Bukhari 13$/);
  await page.locator(".epub-sheet-tools button").last().click();
  await page.getByRole("button", {name:"Bookmarks",exact:true}).click();
  await page.locator(".epub-mark button").first().click();
  await expect(page).toHaveURL(/page=14&leaf=1/);
  await page.setViewportSize(desktop);
  await expect(folios).toHaveText([/Bukhari 13$/, /Bukhari 14$/]);
});

test("a phone bookmark restores a long entry and the contents dialog owns arrow keys", async ({page}) => {
  await page.setViewportSize(phone);
  await open(page, "bukhari?page=2");
  await expect(page.locator(".epub-sheet")).toHaveCount(1);
  const viewport = page.locator(".epub-scroll");
  await viewport.evaluate(el => el.scrollTop = 280);
  const bookmark = page.locator(".epub-sheet-tools button");
  await bookmark.click();
  await viewport.evaluate(el => el.scrollTop = 0);
  await expect(bookmark).toHaveAttribute("aria-pressed","false");
  await page.getByRole("button", {name:"Contents",exact:true}).click();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/page=2$/);
  await page.keyboard.press("Escape");
  await page.getByRole("button", {name:"Bookmarks",exact:true}).click();
  await page.locator(".epub-mark button").first().click();
  await expect.poll(() => viewport.evaluate(el => el.scrollTop)).toBeCloseTo(280,0);
  await expect(bookmark).toHaveAttribute("aria-pressed","true");
});

test("Book details and Contents stay aligned with the title at 70% book size", async ({page}) => {
  await page.addInitScript(() => localStorage.setItem("islamdb.epub.text-size", "70"));
  await page.setViewportSize({width:1290, height:759});
  await open(page, "riyad?page=7");
  await expect(page.getByRole("button", {name:"Book text size"})).toContainText("70%");
  const toolbar = page.locator(".epub-toolbar");
  const details = toolbar.getByRole("link", {name:"Back to book details"});
  const contents = toolbar.getByRole("button", {name:"Contents"});
  const checkRow = async () => {
    const left = (await details.boundingBox())!;
    const right = (await contents.boundingBox())!;
    const title = (await toolbar.getByRole("heading").boundingBox())!;
    expect(left.x + left.width).toBeLessThanOrEqual(right.x);
    expect(right.x + right.width).toBeLessThanOrEqual(title.x);
    for (const control of [left, right])
      expect(control.y + control.height / 2).toBeCloseTo(title.y + title.height / 2, 0);
  };
  await checkRow();
  await page.setViewportSize(phone);
  await expect(page.locator(".epub-sheet")).toHaveCount(1);
  await checkRow();
});

test("Book details returns to the title's own page after turning EPUB pages", async ({page}) => {
  for (const [alias, destination, viewport] of [
    ["en-saheeh-intl", "/quran/en-saheeh-intl", desktop],
    ["en-easy-tajwid", "/quran/tafsir/easy-tajwid", phone],
  ] as const) {
    await page.setViewportSize(viewport);
    await open(page, alias + "?page=2");
    const details = page.getByRole("link", {name:"Back to book details"});
    await expect(details).toHaveAttribute("href", destination);
    if (viewport === phone) {
      await page.locator(".epub-scroll").evaluate(el => el.scrollTop = el.scrollHeight);
      await page.locator(".epub-flow").nth(1).locator(".epub-entry").first().evaluate(el => el.scrollIntoView({block:"start"}));
    }
    else await page.locator(".reading-dock [rel=next]").click();
    await expect(page).not.toHaveURL(/\?page=2$/);
    await details.click();
    await expect(page).toHaveURL(destination);
    const actions = page.getByRole("navigation", {name:"Book actions"});
    const epub = actions.getByRole("link", {name:"Read as EPUB"});
    const start = actions.getByRole("link", {name:"Start reading"});
    await expect(epub).toHaveAttribute("href", "/epub/" + alias);
    await expect(epub).not.toHaveClass(/ux-secondary-action/);
    await expect(epub).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(epub).toHaveCSS("border-top-width", "0px");
    const fontSize = (el:Element) => parseFloat(getComputedStyle(el).fontSize);
    expect(await epub.evaluate(fontSize)).toBeLessThan(await start.evaluate(fontSize));
    await expect(start).toHaveClass(/ux-primary-action/);
    await page.evaluate(() => document.fonts.ready);
    const left = (await epub.boundingBox())!, right = (await start.boundingBox())!;
    expect(left.height).toEqual(right.height);
    expect(left.y).toEqual(right.y);
    expect(left.x + left.width).toBeLessThanOrEqual(right.x);
    expect(right.x + right.width).toBeLessThanOrEqual(viewport.width);
    if (viewport === phone)
      expect(left.y + left.height).toBeLessThanOrEqual((await page.locator(".toc-downloads").boundingBox())!.y);
    await epub.click();
    await expect(page.locator(".epub-title-page")).toBeVisible();
  }
});

test("Quran translations follow the website's passages and titled subpassages", async ({page}) => {
  await open(page, "en-saheeh-intl?page=3");
  const first = page.locator(".epub-entry").first();
  await expect(first.locator(".epub-invocation")).toHaveCount(1);
  await expect(first.locator(".epub-basmalah")).toHaveCount(0);
  await expect(first.locator(".epub-source .quran-ayah:not(.epub-invocation)")).toHaveCount(7);
  const groups = first.locator(".epub-subpassage");
  await expect(groups.locator("h4")).toHaveText([
    "1:1–5 Praise and worship of God alone", "1:6–7 Prayer for guidance on the straight path",
  ]);
  await expect(groups.first().locator(".epub-verse")).toHaveText(["1","2","3","4","5"]);
  await expect(groups.last().locator(".epub-verse")).toHaveText(["6","7"]);
  await expect(groups.first().locator("aside > sup")).toHaveText("1");
  await expect(groups.last().locator("aside > sup")).toHaveText("2");
  await expect(first.locator("aside")).toHaveCount(2);
  await first.locator(".footnote-ref").first().hover();
  await expect(page.getByRole("tooltip")).toContainText(/Lord/);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".epub-folio a").first()).toHaveText("2:1–7");
  await expect(first.locator(".epub-basmalah")).toHaveCount(1);
  await expect(first.locator(".epub-passage-title")).toContainText("Guidance");
  await expect(groups.locator("h4")).toHaveText([
    "2:1–5 Scripture guides those who heed the unseen", "2:6–7 Warnings fail when defiance seals hearts",
  ]);
  await expect(groups.last().locator("h4 a")).toHaveAttribute("href", /\/quran\/en-saheeh-intl\/2\/1\/2$/);
  await expect(groups.first().locator(".epub-source .quran-ayah")).toHaveCount(5);
  await expect(groups.last().locator(".epub-source .quran-ayah")).toHaveCount(2);
  await expect(groups.locator(".epub-commentary p")).toHaveCount(2);
  await expect(first.locator(".epub-verse")).toHaveText(["1","2","3","4","5","6","7"]);
  await expect(first.locator(".epub-verse").last()).toHaveAttribute("href", /\/quran\/en-saheeh-intl\/quran:2:7$/);
  await expect(page.locator(".epub-folio a").first()).toHaveAttribute("href", /\/quran\/en-saheeh-intl\/2\/1$/);
  await open(page, "en-saheeh-intl?page=16");
  await expect(page.locator(".epub-folio a").first()).toHaveText("2:1–7");
  await open(page, "en-saheeh-intl?page=17");
  await expect(page.locator(".epub-folio a").first()).toHaveText("2:8–20");
  await page.getByRole("button", {name:"Contents",exact:true}).click();
  const chapters = page.locator(".epub-chapter");
  await expect(chapters).toHaveCount(115);
  await chapters.nth(9).click();
  await expect(first.locator(".epub-opening h2")).toContainText("9.");
  await expect(first.locator(".epub-basmalah")).toHaveCount(0);
});

test("a note and its backlink scroll on phones without scrolling past the book", async ({page}) => {
  await page.setViewportSize(phone);
  await open(page, "en-saheeh-intl?page=10&leaf=1");
  const marker = page.locator(".epub-entry").first().locator(".footnote-ref").last();
  const note = page.locator((await marker.getAttribute("href"))!);
  await marker.click();
  await expect(note).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await note.locator(".footnote-backref").click();
  await expect(marker).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator(".epub-folio")).toHaveText("2:1–7");
});

test("Aa fits more text on a phone without resizing the site and remembers the setting across books", async ({page}) => {
  await page.setViewportSize(phone);
  await open(page, "en-saheeh-intl?page=3");
  const trigger = page.getByRole("button", {name:"Book text size"});
  const slider = page.getByRole("slider", {name:"Book text size"});
  const sizes = () => page.evaluate(() => {
    const font = (s:string) => parseFloat(getComputedStyle(document.querySelector(s)!).fontSize);
    return {
      controls:["html",".epub-toolbar h1",".reading-dock"].map(font),
      content:[".epub-source",".epub-commentary p",".epub-subpassage h4","aside p"].map(font),
      height:document.querySelector(".epub-flow")!.scrollHeight,
    };
  });
  const before = await sizes();
  await trigger.click();
  await expect(slider).toBeFocused();
  await expect(slider).toHaveValue("100");
  for (let i = 0; i < 3; i++) await slider.press("ArrowLeft");
  await expect(slider).toHaveAttribute("aria-valuetext","85%");
  await expect(page).toHaveURL(/page=3$/);
  const after = await sizes();
  expect(after.controls).toEqual(before.controls);
  expect(after.height).toBeLessThan(before.height);
  after.content.forEach((value, i) => expect(value).toBeLessThan(before.content[i]));
  await slider.press("Escape");
  await expect(slider).toBeHidden();
  await open(page, "bukhari?page=14");
  await expect(trigger).toContainText("85%");
  await trigger.click();
  await page.getByRole("button", {name:"Reset to 100%"}).click();
  await expect(slider).toHaveValue("100");
  await page.locator(".epub-toolbar h1").click();
  await expect(slider).toBeHidden();
  await open(page, "en-saheeh-intl?page=3");
  await expect(trigger).toContainText("100%");
  expect((await sizes()).content).toEqual(before.content);
});

test("resizing a legacy continuation preserves the mobile reading position", async ({page}) => {
  await page.setViewportSize(phone);
  await open(page, "en-saheeh-intl?page=17&leaf=3");
  const trigger = page.getByRole("button", {name:"Book text size"});
  const slider = page.getByRole("slider", {name:"Book text size"});
  const original = page.url();
  const viewport = page.locator(".epub-scroll");
  const scroll = () => viewport.evaluate(el => el.scrollTop);
  const initial = await scroll();
  expect(initial).toBeGreaterThan(0);
  await trigger.click();
  await slider.press("End");
  await expect.poll(scroll).toBeGreaterThan(initial);
  await slider.press("Home");
  await expect.poll(scroll).toBeLessThan(initial);
  await page.getByRole("button", {name:"Reset to 100%"}).click();
  await expect.poll(async () => Math.abs(await scroll() - initial)).toBeLessThan(24);
  await expect(page).toHaveURL(original);
});

test("sharh and history give each language its own page and stack on phones", async ({page}) => {
  for (const [path, kind] of [["arbain-ibndaqiq?page=4","sharh"], ["history?page=2","sirah"]]) {
    await page.setViewportSize(desktop);
    await open(page, path);
    const flow = page.locator(".epub-flow");
    await expect(flow).toHaveCount(2);
    await expect(flow.first().locator(".epub-entry > [lang=en]")).toHaveCount(1);
    await expect(flow.last().locator(".epub-entry > [lang=ar]")).toHaveAttribute("dir","rtl");
    if (kind === "sharh") {
      await expect(flow.first().locator(".epub-source")).toContainText("Islam is based on");
      await expect(flow.first().locator(".epub-commentary")).toContainText("foundation of Islam");
    } else {
      await expect(flow.first().locator(".epub-lead")).toHaveCount(1);
    }
    await page.setViewportSize(phone);
    await expect(page.locator(".epub-scroll .epub-flow").first().locator(".epub-entry")).toHaveCount(2);
  }
});

test("Easy Tajwid reads across joining marks from right to left in centered Arabic headings", async ({page}) => {
  await open(page, "en-easy-tajwid?page=18");
  const heading = page.locator(".epub-commentary h1").filter({hasText:"⁀"});
  await expect(heading).toHaveCSS("direction", "rtl");
  await expect(heading).toHaveCSS("text-align", "center");
  const [first, last] = await heading.locator("span").evaluateAll(spans => spans.map(s => s.getBoundingClientRect().x));
  expect(first).toBeGreaterThan(last);
  const mixed = page.locator(".epub-commentary h2").filter({hasText:"Optional Madd in"});
  await expect(mixed).toHaveCSS("direction", "ltr");
  await expect(mixed.locator("span")).toHaveCSS("direction", "rtl");
});

test("Arabic tafsir starts on the right and continues through the explanation", async ({page}) => {
  await open(page, "iji?page=555");
  await expect(page.locator(".epub-flow")).toHaveAttribute("dir","rtl");
  await expect(page.locator(".epub-source .quran-ayah")).toHaveCount(4);
  await expect(page.locator(".epub-folio").last()).toHaveText("112:1–4");
  const source = await page.locator(".epub-source").boundingBox();
  expect(source!.x).toBeGreaterThan(desktop.width / 2);
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/page=555&leaf=2/);
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/page=555$/);
});

test("EPUB turns from the spine, mirrors Arabic pages and respects reduced motion", async ({page}) => {
  await page.emulateMedia({reducedMotion:"no-preference"});
  await open(page, "bukhari?page=14");
  await expect(page.locator("[data-page-turn]")).toHaveCount(0);
  await page.locator('.reading-dock [rel="next"]').click();
  await expectPageTurn(page, "left");
  await expect(page).toHaveURL(/page=16$/);
  await page.keyboard.press("ArrowLeft");
  await expectPageTurn(page, "right");
  await expect(page).toHaveURL(/page=14$/);
  await open(page, "iji?page=555");
  await page.keyboard.press("ArrowRight");
  await expectPageTurn(page, "right");
  await page.setViewportSize(phone);
  await open(page, "bukhari?page=2");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".epub-scroll")).toBeVisible();
  await expect(page.locator("[data-page-turn]")).toHaveCount(0);
});

test("Fadail advances through the introduction to 1a on desktop", async ({page}) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await open(page, "fadail?page=2");
  const folio = page.locator(".epub-folio").first();
  await expect(folio).toHaveText("Introduction");
  const seen = new Set<number>();
  while (await folio.textContent() === "Introduction") {
    const x = await page.locator(".epub-flow").first().evaluate(el => el.getBoundingClientRect().x);
    expect(seen.has(x), page.url()).toBe(false);
    seen.add(x);
    const next = page.locator(".reading-dock [rel=next]");
    const href = await next.getAttribute("href");
    await next.click();
    await expect(page).toHaveURL(href!);
    await expect(page.locator(".epub-spread")).toHaveAttribute("aria-busy", "false");
  }
  await expect(folio).toHaveText(/Fadail al-Aamal 1a$/);
});

test.describe("mobile Fadail", () => {
  test.use({hasTouch:true, isMobile:true, viewport:phone});
  test("vertical touch scrolling crosses the introduction once and continues into 1b", async ({page}) => {
    await open(page,"fadail?page=2");
    const viewport = page.locator(".epub-scroll");
    await expect(page.locator(".reading-dock [data-paging]").first()).toBeHidden();
    const session = await page.context().newCDPSession(page);
    for (const y of [620,540,460,380,300,0]) {
      await session.send("Input.dispatchTouchEvent",{type:y===620?"touchStart":y?"touchMove":"touchEnd",touchPoints:y?[{x:200,y}]:[]});
    }
    await expect.poll(() => viewport.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await viewport.evaluate(el => el.scrollTop = el.firstElementChild!.scrollHeight - 300);
    const flows = viewport.locator(".epub-flow");
    await expect(flows.nth(1)).toBeInViewport();
    await expect(flows.first()).toBeInViewport();
    for (const [i,number] of ["1a","1b"].entries()) {
      const entry = flows.nth(1).locator(".epub-entry").nth(i);
      await entry.evaluate(el => el.scrollIntoView({block:"start"}));
      await expect(page.locator(".epub-folio")).toHaveText("Fadail al-Aamal " + number);
    }
    await expect(flows).toHaveCount(2);
    await expect(page.locator("[data-page-turn]")).toHaveCount(0);
  });
});

test("Fadail page turns only lay out entries intersecting each spread", async ({page}) => {
  await page.emulateMedia({reducedMotion:"no-preference"});
  await open(page, "fadail?page=4");
  const live = page.locator(".epub-reader > .epub-spread .epub-entry");
  const count = await live.count();
  expect(count).toBeGreaterThan(2);
  for (const key of ["ArrowRight", "ArrowLeft"]) {
    await page.keyboard.press(key);
    const copies = await page.waitForFunction(() => {
      const spreads = document.querySelectorAll("[data-page-turn] > .epub-spread");
      if (spreads.length === 3) return Array.from(spreads, spread => spread.querySelectorAll(".epub-entry").length);
    });
    for (const entries of await copies.jsonValue()) {
      expect(entries).toBeGreaterThan(0);
      expect(entries).toBeLessThanOrEqual(2);
    }
    await expect(page.locator("[data-page-turn]")).toHaveCount(0);
    await expect(live).toHaveCount(count);
  }
});
