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

test("retry replaces an incomplete download at the same reading position", async ({page}) => {
  const incomplete = new JSZip();
  incomplete.file("book/nav.xhtml", '<nav><a href="details.xhtml" data-items="details">Book details</a><a href="1.xhtml" data-items="entry-1">Chapter</a></nav>');
  const body = await incomplete.generateAsync({type:"nodebuffer"});
  await page.route("**/books/bukhari/download.epub", r => r.fulfill({body}), {times:1});
  await page.goto("/epub/bukhari?page=2", {waitUntil:"domcontentloaded"});
  await page.getByRole("button", {name:"Retry",exact:true}).click();
  await expect(page.locator(".epub-folio").first()).toHaveText(/Bukhari 1$/, {timeout:20000});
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
  await page.locator(".reading-dock [rel=next]").click();
  await expect(page).toHaveURL(/page=2&leaf=1/);
  await page.locator(".epub-sheet-tools button").click();
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/page=2$/);
  await page.getByRole("button", {name:"Contents",exact:true}).click();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/page=2$/);
  await page.keyboard.press("Escape");
  await page.getByRole("button", {name:"Bookmarks",exact:true}).click();
  await page.locator(".epub-mark button").first().click();
  await expect(page).toHaveURL(/page=2&leaf=1/);
  await expect(page.locator(".epub-sheet-tools button")).toHaveAttribute("aria-pressed","true");
});

test("Quran translations flow by website passage with individual links, invocation and notes", async ({page}) => {
  await open(page, "en-khattab?page=3");
  const first = page.locator(".epub-entry").first();
  await expect(first.locator(".epub-invocation")).toHaveCount(1);
  await expect(first.locator(".epub-basmalah")).toHaveCount(0);
  await expect(first.locator(".epub-source .quran-ayah:not(.epub-invocation)")).toHaveCount(7);
  await expect(first.locator(".epub-commentary p").last().locator(".epub-verse")).toHaveCount(7);
  await expect(first.locator("aside")).toHaveCount(2);
  await first.locator(".footnote-ref").first().hover();
  await expect(page.getByRole("tooltip")).toContainText(/Lord/);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".epub-folio a").first()).toHaveText("2:1–7");
  await expect(first.locator(".epub-basmalah")).toHaveCount(1);
  await expect(first.locator(".epub-passage-title")).toContainText("Guidance");
  await expect(first.locator(".epub-source")).toHaveCount(1);
  await expect(first.locator(".epub-commentary p")).toHaveCount(1);
  await expect(first.locator(".epub-verse")).toHaveText(["1","2","3","4","5","6","7"]);
  await expect(first.locator(".epub-verse").last()).toHaveAttribute("href", /\/quran\/en-khattab\/quran:2:7$/);
  await expect(page.locator(".epub-folio a").first()).toHaveAttribute("href", /\/quran\/en-khattab\/2\/1$/);
  await open(page, "en-khattab?page=16");
  await expect(page.locator(".epub-folio a").first()).toHaveText("2:1–7");
  await open(page, "en-khattab?page=17");
  await expect(page.locator(".epub-folio a").first()).toHaveText("2:8–20");
  await page.getByRole("button", {name:"Contents",exact:true}).click();
  const chapters = page.locator(".epub-chapter");
  await expect(chapters).toHaveCount(115);
  await chapters.nth(9).click();
  await expect(first.locator(".epub-opening h2")).toContainText("9.");
  await expect(first.locator(".epub-basmalah")).toHaveCount(0);
});

test("a note and its backlink turn phone pages without scrolling past the book", async ({page}) => {
  await page.setViewportSize(phone);
  await open(page, "en-khattab?page=10&leaf=2");
  const marker = page.locator(".epub-entry").first().locator(".footnote-ref").last();
  const note = page.locator((await marker.getAttribute("href"))!);
  await marker.click();
  await expect(note).toBeInViewport();
  await expect(page).toHaveURL(/leaf=3#/);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await note.locator(".footnote-backref").click();
  await expect(marker).toBeInViewport();
  await expect(page).toHaveURL(/leaf=2#/);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const text = page.locator(".epub-text");
  const size = () => text.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  const before = await size();
  await page.locator(".reading-dock").getByText("A+").click();
  await expect.poll(size).toBeGreaterThan(before);
  await expect(page.locator(".epub-folio")).toHaveText("2:1–7");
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
      await expect(flow.first().locator(".epub-source")).toContainText("Prophet");
      await expect(flow.first().locator(".epub-commentary")).toContainText("Muslim");
    } else {
      await expect(flow.first().locator(".epub-lead")).toHaveCount(1);
    }
    await page.setViewportSize(phone);
    await expect(flow).toHaveCount(1);
    await expect(flow.locator(".epub-entry")).toHaveCount(2);
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(/leaf=1/);
  }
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
