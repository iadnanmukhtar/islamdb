import { openMushafPage } from "./page-turn";
import { expect, test } from "@playwright/test";

test.use({reducedMotion:"reduce", viewport:{width:1240, height:916}, hasTouch:true});
test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("horizontal phone swipes leave continuous reading in place and bookmark taps still work", async ({page, browserName}) => {
  test.skip(browserName !== "chromium", "Native touch injection needs CDP");
  await page.setViewportSize({width:390, height:844});
  await page.goto("/epub/bukhari?page=2");
  const spread = page.locator('.epub-spread[aria-busy="false"]');
  await expect(spread).toBeVisible();
  const touch = await page.context().newCDPSession(page);
  const swipe = async (from:number, to:number) => {
    const y = 360;
    await touch.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[{x:from, y}]});
    await touch.send("Input.dispatchTouchEvent", {type:"touchMove", touchPoints:[{x:to, y}]});
    await touch.send("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]});
  };
  await swipe(300, 100);
  await expect(page).toHaveURL(/page=2$/);
  await expect(spread.locator(".epub-scroll")).toBeVisible();
  await swipe(100, 300);
  await expect(page).toHaveURL(/page=2$/);
  const bookmark = spread.locator(".epub-sheet-tools button");
  await bookmark.tap();
  await expect(bookmark).toHaveAttribute("aria-pressed", "true");
});

test("text selection, multi-touch and cancelled gestures keep the EPUB open at the same place", async ({page}) => {
  await page.goto("/epub/bukhari?page=14");
  const spread = page.locator('.epub-spread[aria-busy="false"]');
  await spread.evaluate(el => {
    const text = el.querySelector(".epub-body p")!;
    const pointer = (type:string, clientX:number, pointerId = 1) =>
      text.dispatchEvent(new PointerEvent(type, {clientX, pointerId, isPrimary:pointerId === 1, bubbles:true}));
    pointer("pointerdown", 180);
    window.getSelection()!.selectAllChildren(text);
    pointer("pointerup", 100);
    window.getSelection()!.removeAllRanges();
    pointer("pointerdown", 180);
    pointer("pointerdown", 200, 2);
    pointer("pointerup", 100);
    pointer("pointerup", 290, 2);
    pointer("pointerdown", 180);
    pointer("pointercancel", 150);
    pointer("pointerup", 100);
  });
  await expect(page).toHaveURL(/page=14$/);
  await expect(spread.locator(".epub-folio")).toHaveText([/Bukhari 13$/, /Bukhari 14$/]);
});

test("EPUB ignores vertical and zoom input and turns only once per trackpad gesture", async ({page}) => {
  await page.goto("/epub/bukhari?page=14");
  const spread = page.locator('.epub-spread[aria-busy="false"]');
  const accepted = await spread.evaluate(el => {
    const wheel = (deltaX:number, deltaY:number, ctrlKey = false) =>
      el.dispatchEvent(new WheelEvent("wheel", {deltaX, deltaY, ctrlKey, bubbles:true, cancelable:true}));
    return [wheel(70, 100), wheel(80, 0, true), wheel(20, 1), wheel(26, 0), wheel(90, 1)];
  });
  expect(accepted).toEqual([true, true, false, false, false]);
  await expect(spread.locator(".epub-folio")).toHaveText([/Bukhari 15$/, /Bukhari 16$/]);
  await page.goto("/epub/iji?page=555");
  await spread.dispatchEvent("wheel", {deltaX:-80});
  await expect(page).toHaveURL(/page=555&leaf=2$/);
});

test("a Mushaf swipe suppresses the follow-up click and the next tap still selects a word", async ({page}) => {
  await openMushafPage(page, "/quran/page/21");
  await page.locator('[data-mushaf-page="21"] .quran-mushaf-opener').click();
  const spread = page.locator(".quran-mushaf-spread");
  // The opener can restore a selection on the first word of 2:135.
  const word = spread.locator('button[data-ayah="2:139"]').nth(1);
  const clicked = await word.evaluate(el => {
    const pointer = {pointerType:"touch", pointerId:1, isPrimary:true, bubbles:true};
    el.dispatchEvent(new PointerEvent("pointerdown", {...pointer, clientX:100}));
    el.dispatchEvent(new PointerEvent("pointerup", {...pointer, clientX:200}));
    return el.dispatchEvent(new MouseEvent("click", {detail:1, cancelable:true, bubbles:true}));
  });
  expect(clicked).toBe(false);
  await expect(page).toHaveURL(/\/quran\/page\/23$/);
  await expect(spread.locator(".quran-mushaf-page-number").first()).toHaveText("23");
  await spread.dispatchEvent("wheel", {deltaX:65});
  await expect(page).toHaveURL(/\/quran\/page\/21$/);
  await word.tap();
  await expect(spread.getByRole("complementary", {name:"Translation of Quran 2:139"})).toBeVisible();
});

for (const mushaf of [false, true]) {
  test(`${mushaf ? "Mushaf" : "EPUB"} turns once per swipe despite uneven momentum`, async ({page}) => {
    await page.emulateMedia({reducedMotion:"no-preference"});
    if (mushaf) {
      await openMushafPage(page, "/quran/page/21");
      await page.locator('[data-mushaf-page="21"] .quran-mushaf-opener').click();
    } else await page.goto("/epub/fadail?page=4");
    const spread = page.locator(mushaf ? ".quran-mushaf-spread:not([data-page-turn] *)" : '.epub-reader > .epub-spread[aria-busy="false"]');
    await expect(spread).toBeVisible();
    const swipe = (direction:number) => spread.evaluate(async (el, sign) => {
      for (const delta of [72,54,32,20,34,22,18,11,19,14,10,8,6,-2,2,1]) {
        el.dispatchEvent(new WheelEvent("wheel", {deltaX:sign * delta, bubbles:true, cancelable:true}));
        await new Promise(requestAnimationFrame);
      }
    }, direction * (mushaf ? -1 : 1));
    const first = mushaf ? "/quran/page/23" : "/epub/fadail?page=4&leaf=2";
    await swipe(1);
    await expect(page).toHaveURL(first);
    // Low momentum ticks must neither turn a page nor block the next swipe.
    await spread.evaluate(async el => {
      for (let i = 0; i < 16; i++) {
        el.dispatchEvent(new WheelEvent("wheel", {deltaX:4, bubbles:true, cancelable:true}));
        await new Promise(requestAnimationFrame);
      }
    });
    await expect(page).toHaveURL(first);
    await swipe(1);
    await expect(page).toHaveURL(mushaf ? "/quran/page/25" : "/epub/fadail?page=5&leaf=1");
    await page.waitForTimeout(110);
    await swipe(-1);
    await expect(page).toHaveURL(first);
  });
}
