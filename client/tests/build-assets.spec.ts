import { expect, test } from "@playwright/test";

// The dev server serves Vite modules. These checks exercise the emitted production files.
test.beforeEach(async ({ request }) => {
  const response = await request.get("/offline");
  test.skip(!(await response.text()).includes("/_build/assets/"), "Requires a built reader");
});

test("Quran navigation loads route modules and styles from the shared build", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
  try {
    await context.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    const page = await context.newPage();
    const assets: string[] = [];
    const failures: string[] = [];
    page.on("request", r => {
      const path = new URL(r.url()).pathname;
      if (path.includes("/_build/")) assets.push(path);
    });
    page.on("response", r => {
      if (r.url().includes("/_build/") && !r.ok()) failures.push(r.url());
    });
    await page.goto("/quran/en-saheeh-intl", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#toc-details-toggle")).toHaveAttribute("aria-expanded", "false");
    const initial = assets.length;
    // Solid Router preloads the linked EPUB route and Vite loads its JS and CSS dependencies.
    await page.getByRole("link", { name: "Read as EPUB" }).hover();
    await expect.poll(() => assets.slice(initial).some(path => path.endsWith(".css"))).toBe(true);
    await page.getByRole("link", { name: "Start reading" }).click();
    await expect(page.locator("main.quran-study-layout")).toBeVisible();
    expect(await page.evaluate(() => new URL(performance.getEntriesByType("navigation")[0].name).pathname)).toBe("/quran/en-saheeh-intl");
    expect(initial).toBeGreaterThan(0);
    const navigation = assets.slice(initial);
    expect(navigation.some(path => path.endsWith(".js"))).toBe(true);
    expect(navigation.some(path => path.endsWith(".css"))).toBe(true);
    expect(assets.filter(path => !path.startsWith("/_build/assets/"))).toEqual([]);
    expect(failures).toEqual([]);
  } finally {
    await context.close();
  }
});

test("Quran service worker precaches shared assets and serves the offline document", async ({ context, page, request }) => {
  await context.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  const builds: string[] = [];
  context.on("request", r => {
    const path = new URL(r.url()).pathname;
    if (path.includes("/_build/")) builds.push(path);
  });
  await page.goto("/quran/en-saheeh-intl", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const cached = await page.evaluate(async () => {
    const keys = await Promise.all((await caches.keys()).map(async name => (await caches.open(name)).keys()));
    return keys.flat().map(r => new URL(r.url).pathname).filter(path => path.includes("/_build/"));
  });
  expect(cached.length).toBeGreaterThan(0);
  expect([...cached, ...builds].every(path => path.startsWith("/_build/assets/"))).toBe(true);
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("islamdb");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const tx = db.transaction("pages");
      const keys = tx.objectStore("pages").getAllKeys();
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      return keys.result.some(key => String(key).split("?")[0] === "/pages/quran/en-saheeh-intl");
    } finally { db.close(); }
  })).toBe(true);
  await context.setOffline(true);
  const fallback = await page.goto("/quran/en-saheeh-intl/2/1", { waitUntil: "domcontentloaded" });
  expect(fallback?.fromServiceWorker()).toBe(true);
  const html = await fallback!.text();
  expect(html).toContain('id="offline-entry"');
  expect(html).toMatch(/<script type="module"[^>]*src="\/_build\/assets\//);
  expect(builds.filter(path => path.startsWith("/quran/_build/"))).toEqual([]);
  await page.goto("/quran/en-saheeh-intl");
  await expect(page.getByRole("heading", {name: "Translation: Saheeh International", exact: true})).toBeVisible();
  const hadith = await request.get("/muslim");
  expect(await hadith.text()).toMatch(/<script type="module"[^>]*src="\/_build\/assets\//);
});

test("versioned and stable assets send their respective CDN cache headers", async ({request}) => {
  const html = await (await request.get("/offline")).text();
  const asset = html.match(/src="(\/_build\/assets\/[^"]+\.js)"/)?.[1];
  expect(asset).toBeTruthy();
  for (const path of [asset!, "/quran" + asset]) {
    const response = await request.head(path);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toMatch(/max-age=31536000.*immutable/);
  }
  for (const path of ["/static/img/logo2.svg", "/icon192.png", "/manifest.webmanifest"]) {
    const response = await request.head(path);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toMatch(/max-age=0, s-maxage=300, must-revalidate/);
  }
});
