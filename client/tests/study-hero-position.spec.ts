import { test, expect } from "@playwright/test";

test("Study places one hero before the subsection containing the first selected ayah", async ({ page }) => {
  for (const selection of ["255", "256", "257-258"]) {
    await page.goto("/quran:2:" + selection);
    const hero = page.locator(".quran-study-hero");
    await expect(hero).toHaveCount(1);
    await expect.poll(() => hero.evaluate(element => {
      const controls = document.querySelector(".commentary-book-switcher")!;
      return Math.abs(element.getBoundingClientRect().top - controls.getBoundingClientRect().bottom - 8);
    })).toBeLessThan(2);
    const group = page.locator(".quran-study-hero + .quran-study-group");
    await expect(group.locator('[data-study-ayah="2:' + selection.split("-")[0] + '"]').first()).toBeAttached();
    await expect(page.locator(".quran-study-section-header ~ .quran-study-hero")).toHaveCount(1);
  }
});

test("a slow reload preserves the 2:35 hero position after browser restoration", async ({ page }) => {
  await page.goto("/quran:2:35");
  const hero = page.locator(".quran-study-hero");
  await expect(hero).toBeInViewport();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.addInitScript(() => {
    let moves = 0;
    window.addEventListener("scroll", () => {
      document.documentElement.dataset.scrollMoves = String(++moves);
    });
  });
  const images = Promise.withResolvers<void>();
  await page.route("**/*", async route => {
    if (route.request().resourceType() === "image") await images.promise;
    await route.continue();
  });
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(hero).toBeInViewport();
  } finally {
    images.resolve();
  }
  await page.waitForLoadState("load");
  // Allow enough time to catch a late restoration or a second scroll during hydration.
  await page.waitForTimeout(900);
  expect(await page.locator("html").getAttribute("data-scroll-moves")).toBe("1");
  expect(await page.evaluate(() => history.scrollRestoration)).toBe("auto");
  await expect(hero).toBeInViewport();
});

test("refreshing translations after sign-in keeps the Study hero mounted", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "reader", token: "fixture" }));
  });
  const session = Promise.withResolvers<void>();
  await page.route("**/api/v1/login/session", async route => {
    await session.promise;
    await route.fulfill({ json: { user: { uid: "reader" } } });
  });
  await page.goto("/quran:2:45");
  const hero = page.locator(".quran-study-hero");
  await expect(hero).toBeInViewport();
  await hero.evaluate(element => {
    const observer = new MutationObserver(() => {
      if (!element.isConnected) {
        document.documentElement.dataset.heroDetached = "true";
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  const response = page.waitForResponse("**/api/v1/login/session", { timeout: 5000 });
  session.resolve();
  await response;
  await page.waitForLoadState("networkidle", { timeout: 10000 });
  expect(await page.locator("html").getAttribute("data-hero-detached")).toBeNull();
  await expect(hero).toBeInViewport();
});
