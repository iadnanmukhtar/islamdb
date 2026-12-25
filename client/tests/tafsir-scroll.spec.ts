import { expect, test, type Page } from "@playwright/test";

const book = "/quran/tafsir/easy-tajwid";
const path = (ref: string) => book + "/quran:" + ref;
const passage = (page: Page, ref: string) => page.locator(`[data-passage-url="${path(ref)}"]`);

test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

async function open(page: Page, ref: string) {
  await page.goto(path(ref));
  await expect(page.locator(".reading-dock a[rel]").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function active(page: Page, ref: string, prev: string, next: string) {
  await expect(page).toHaveURL(path(ref));
  await expect(page.locator(".reading-dock [rel=prev]")).toHaveAttribute("href", path(prev));
  await expect(page.locator(".reading-dock [rel=next]")).toHaveAttribute("href", path(next));
}

async function checkStart(page: Page, ref: string, prev: string, next: string, gesture: () => Promise<void>) {
  await open(page, ref);
  const ayah = passage(page, ref).locator(":scope > .tafsir-source-ayahs");
  const top = () => ayah.evaluate(el => el.getBoundingClientRect().top);
  const before = await top();
  const requests: string[] = [];
  page.on("request", request => requests.push(request.url()));
  await gesture();
  await page.waitForLoadState("networkidle");
  expect(requests.some(url => url.includes("/pages" + path(prev)))).toBe(false);
  await expect(passage(page, prev)).toHaveCount(0);
  await active(page, ref, prev, next);
  await expect(passage(page, next)).toHaveCount(0);
  await expect.poll(async () => Math.abs(await top() - before)).toBeLessThan(2);
  await page.evaluate(async () => {
    window.scrollBy({ top: 8, behavior: "instant" });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  await active(page, ref, prev, next);
  await page.evaluate(() => window.scrollBy({ top: -600, behavior: "instant" }));
  await active(page, ref, prev, next);
  await page.locator(".reading-dock [rel=prev]").click();
  await expect(page).toHaveURL(path(prev));
}

test("scrolling up within al-Falaq keeps the ayah and dock in place", async ({ page }) => {
  await checkStart(page, "113:4", "113:3", "113:5", async () => {
    await page.mouse.move(480, 450);
    await page.mouse.wheel(0, -300);
  });
  await active(page, "113:3", "113:2", "113:4");
  await expect(page.locator(".tafsir-passage .quran-surah-heading")).toHaveCount(1);
  await expect(page.locator(".tafsir-passage .chapter-heading-block")).toHaveCount(1);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 900 }, hasTouch: true });
  test("a slow opening translation leaves the previous passage on screen", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const translation = "**/api/v1/pages/quran/en-saheeh-intl/quran:1:1";
    let resume!: () => void;
    const paused = new Promise<void>(resolve => { resume = resolve; });
    await page.route(translation, async route => {
      await paused;
      await route.continue();
    });
    await open(page, "114:6");
    const requested = page.waitForRequest(translation);
    const position = await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      return window.scrollY;
    });
    const next = passage(page, "113:1");
    try {
      await requested;
      await expect(next.locator(".quran-surah-heading")).toBeAttached();
      await expect(passage(page, "114:6")).toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBe(position);
      await active(page, "114:6", "114:5", "113:1");
    } finally {
      resume();
    }
    await expect(next.locator(".quran-basmalah-translation")).toBeVisible();
    await expect(page.locator("[data-passage-url]")).toHaveCount(2);
    await active(page, "114:6", "114:5", "113:1");
    await next.evaluate(el => el.scrollIntoView({ behavior: "instant", block: "start" }));
    await active(page, "113:1", "114:6", "113:2");
  });

  test("pulling down at the top of 113:1 keeps 113:1 until Previous is selected", async ({ page }) => {
    await checkStart(page, "113:1", "114:6", "113:2", async () => {
      const touch = await page.context().newCDPSession(page);
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 180, y: 300 }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 180, y: 365 }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    });
    await active(page, "114:6", "114:5", "113:1");
    await expect(page.locator(".reader-section-nav tr[aria-current] td").first()).toHaveText("114:1");
  });
});

test("scrolling between 114:6 and 113:1 keeps both surah headings in reading order", async ({ page }) => {
  await open(page, "114:6");
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  const next = passage(page, "113:1");
  await expect(next).toBeAttached();
  await next.evaluate(el => el.scrollIntoView({ behavior: "instant", block: "start" }));
  await active(page, "113:1", "114:6", "113:2");
  await expect(page.locator(".chapter-rail [rel=prev]")).toHaveText(/^114 /);
  await expect(page.locator(".chapter-rail [rel=next]")).toHaveText(/^112 /);
  await page.evaluate(() => window.scrollBy({ top: -600, behavior: "instant" }));
  await active(page, "114:6", "114:5", "113:1");
  await expect(page.locator(".tafsir-passage .quran-surah-heading [lang=en] h2")).toHaveText([/^114\./, /^113\./]);
  await expect(page.locator(".tafsir-passage .chapter-heading-block")).toHaveCount(2);
});

test("Easy Tajwid keeps the introduction separate and links back to it from 114:1", async ({ page }) => {
  await open(page, "114:1");
  const first = passage(page, "114:1");
  await expect(first).toContainText("Types of Hamzah");
  await expect(first).not.toContainText("A Different Approach to Learning Tajwīd");
  await expect(first.locator(".chapter-introduction-panel")).toHaveCount(0);
  await expect(first.locator(".footnote-ref")).toHaveCount(6);
  await expect(first.locator(".footnotes li")).toHaveCount(6);
  await expect(first.getByRole("link", { name: "YouTube", exact: true })).toHaveAttribute("href", "https://www.youtube.com/watch?v=Loj4DmcjwVM");
  const introduction = book + "/introduction";
  await expect(page.locator(".chapter-rail").getByRole("link", { name: "Introduction", exact: true })).toHaveAttribute("href", introduction + "/1");
  await expect(page.locator(".tafsir-adjacent [rel=prev]")).toHaveAttribute("href", introduction);
  const previous = page.locator(".reading-dock [rel=prev]");
  await expect(previous).toHaveAttribute("href", introduction);
  await previous.click();
  await expect(page).toHaveURL(introduction);
  await expect(page.locator("main.book-introduction article")).toBeVisible();
});

test("Easy Tajwid stops at the last covered passage", async ({ page, request }) => {
  const { ranges } = await (await request.get("/api/v1/pages" + book)).json();
  const last = Math.min(...Object.keys(ranges).map(Number));
  const [start, end] = ranges[last].at(-1);
  await open(page, last + ":" + start + (end > start ? "-" + end : ""));
  await expect(page.locator('.reading-dock [aria-label="Next page"]')).toBeDisabled();
  await expect(page.locator(".tafsir-adjacent [rel=next], .chapter-rail [rel=next]")).toHaveCount(0);
});

test("arrow keys follow the active passage across a surah boundary", async ({ page }) => {
  await open(page, "114:6");
  await page.keyboard.press("ArrowRight");
  await active(page, "113:1", "114:6", "113:2");
  await page.keyboard.press("ArrowLeft");
  await active(page, "114:6", "114:5", "113:1");
});
