import { expect, test } from "@playwright/test";

for (const path of ["/bukhari:182", "/quran/page/2", "/about", "/notebook"]) {
  test("flush returns to " + path + " with the other URL parameters intact", async ({page}) => {
    let flushed = 0;
    await page.route("**/api/v1/admin/content/flush", async route => {
      expect(route.request().method()).toBe("POST");
      const {tags} = route.request().postDataJSON();
      expect(Array.isArray(tags)).toBe(true);
      if (path === "/bukhari:182") expect(tags.some((tag: string) => tag.startsWith("item:"))).toBe(true);
      if (path === "/quran/page/2") {
        expect(tags.some((tag: string) => tag.startsWith("key:"))).toBe(true);
        expect(tags.some((tag: string) => tag.startsWith("heading:"))).toBe(false);
      }
      flushed++;
      await route.fulfill({json:{flushed:true}});
    });
    await page.goto(path + "?flush&lang=en#reader");
    await expect(page).toHaveURL(url => url.pathname === path && url.search === "?lang=en" && url.hash === "#reader");
    expect(flushed).toBe(1);
  });
}
test("anonymous visits cannot evict the server cache", async ({page}) => {
  await page.goto("/about?flush");
  await expect(page.getByRole("status").filter({hasText:/sign in/i})).toBeVisible();
  await expect(page).toHaveURL(/\?flush$/);
});

test("flushing a warm document refreshes its HTTP-cached JSON and reloads the clean URL", async ({page}) => {
  // Intercept only the privileged write in page JavaScript. Playwright routing
  // disables Chromium's HTTP cache and would mask the stale-response regression.
  await page.addInitScript(() => {
    performance.setResourceTimingBufferSize(5000);
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input.toString(), location.href);
      if (url.pathname === "/api/v1/admin/content/flush" && init?.method === "POST")
        return Response.json({flushed: true});
      const response = await nativeFetch(input, init);
      if (init?.cache === "reload" && url.pathname === "/api/v1/pages/bukhari:1")
        sessionStorage.setItem("flushed-reader-json", String(response.status));
      return response;
    };
  });
  await page.goto("/bukhari:1");
  const jsonUrl = await page.evaluate(async () => {
    const url = new URL("/api/v1/pages/bukhari:1?similar=defer", location.href).href;
    await (await fetch("/api/v1/pages/bukhari:2?similar=defer")).arrayBuffer();
    for (let i = 0; i < 2; i++) await (await fetch(url)).arrayBuffer();
    return url;
  });
  await expect.poll(() => page.evaluate(url =>
    (performance.getEntriesByName(url).at(-1) as PerformanceResourceTiming)?.transferSize, jsonUrl)).toBe(0);
  const reloaded = page.waitForEvent("domcontentloaded", {predicate: () => page.url().endsWith("/bukhari:1#reader")});
  await page.goto("/bukhari:1?flush#reader", {waitUntil: "commit"});
  await reloaded;
  await expect(page).toHaveURL(/\/bukhari:1#reader$/);
  expect(await page.evaluate(() => sessionStorage.getItem("flushed-reader-json"))).toBe("200");
  const navigation = await page.evaluate(() => {
    const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return {type: entry.type, bytes: entry.transferSize};
  });
  expect(navigation.type).toBe("reload");
  expect(navigation.bytes).toBeGreaterThan(0);
  const neighbor = await page.evaluate(async () => {
    const response = await fetch("/api/v1/pages/bukhari:2?similar=defer");
    await response.arrayBuffer();
    return response.url;
  });
  await expect.poll(() => page.evaluate(url =>
    (performance.getEntriesByName(url).at(-1) as PerformanceResourceTiming)?.transferSize, neighbor)).toBe(0);
});
