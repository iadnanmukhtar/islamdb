import { expect, test, type Page } from "@playwright/test";

async function legacyIntroductionCache(page: Page, target: string) {
  await page.addInitScript(target => {
    sessionStorage.setItem("sunnah-seen", "1");
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await nativeFetch(input, init);
      if (new URL(response.url).pathname !== "/api/v1/pages" + target || init?.cache === "reload") return response;
      const data = await response.json();
      if (target.endsWith("/introduction")) {
        for (const row of data.items) {
          row.h2 = row.sourceH2;
          delete row.sourceH2;
        }
      } else if (data.navigation) delete data.navigation.prev;
      else data.previousTitle = "Prev: Hisn 0";
      return Response.json(data);
    };
  }, target);
}

test("an older introduction response with source numbering is refreshed before navigation", async ({page}) => {
  await legacyIntroductionCache(page, "/lulu-marjan/introduction");
  await page.goto("/lulu-marjan");
  await page.locator('#toc a[href="/lulu-marjan/introduction"]').first().click();
  await expect(page.locator("article[data-article-url]").first()).toHaveAttribute("data-article-url", "/lulu-marjan/introduction/1");
});

for (const [lastArticle, firstPassage] of [
  ["/hisn/introduction/2", "/hisn/1/1"],
  ["/sharh/sharh-hisn/introduction/11", "/sharh/sharh-hisn/bukhari:6314"],
]) test(`a cached first passage at ${firstPassage} refreshes its link back to Introduction`, async ({page}) => {
  await legacyIntroductionCache(page, firstPassage);
  await page.goto(lastArticle);
  await page.locator("[data-reader-next]").click();
  await expect(page).toHaveURL(firstPassage);
  const previous = page.locator(".reading-dock [rel=prev]");
  await expect(previous).toHaveAttribute("href", lastArticle.slice(0, lastArticle.lastIndexOf("/")));
  await expect(previous).toHaveAttribute("title", "Introduction");
});

test("browser storage retains Quran metadata and the drawer while temporary hadith pages use the HTTP cache", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran");
  async function counts() {
    return page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("islamdb");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        if (!db.objectStoreNames.contains("pages")) return {metadata:false, drawer:false, bounded:0};
        const rows = await new Promise<any[]>((resolve, reject) => {
          const request = db.transaction("pages").objectStore("pages").getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        return {
          metadata: rows.some(row => row.key === "/reader/quran/contents" && row.retention === "static" && row.contentPolicy === "quran.metadata"),
          drawer: rows.some(row => row.key === "/reader/quran/drawer" && row.retention === "static" && row.contentPolicy === "quran.metadata"),
          bounded: rows.filter(row => row.retention === "lru").length,
        };
      } finally { db.close(); }
    });
  }
  await expect.poll(async () => (await counts()).metadata).toBe(true);
  await page.locator('button[aria-controls="quran-navigation-rail"]:visible').first().click();
  await expect.poll(async () => (await counts()).drawer).toBe(true);
  await page.goto("/bukhari:1");
  await expect.poll(counts).toEqual({metadata:true, drawer:true, bounded:0});
});

for (const version of [40, 50, 60]) test("upgrading reader database " + version + " preserves personal data and indexes JSON content policies", async ({ page }) => {
  // Establish the site's origin before the application opens Dexie.
  await page.goto("/static/img/logo2.svg");
  await page.evaluate(async version => {
    const open = indexedDB.open("islamdb-study", version);
    open.onupgradeneeded = () => {
      const db = open.result;
      const pages = db.createObjectStore("pages", {keyPath:"key"});
      if (version >= 60) pages.createIndex("contentPolicy", "contentPolicy");
      pages.createIndex("used", "used");
      pages.createIndex("retention", "retention");
      pages.createIndex("[retention+used]", ["retention", "used"]);
      pages.put({key:"/fixture/old-row", retention:version >= 50 ? "static" : "lru", data:{}, used:1, expires:Date.now()+100000});
      const notes = db.createObjectStore("notes", {keyPath:["owner", "source_key"]});
      notes.createIndex("owner", "owner");
      for (let id = 0; id < 70; id++) notes.put({owner:"guest", source_key:String(id), text:"saved draft " + id});
      const reviews = db.createObjectStore("reviews", {keyPath:"attempt_token"});
      reviews.createIndex("owner", "owner");
      reviews.put({attempt_token:"example", owner:"guest"});
      db.createObjectStore("notebookStarts", {keyPath:"owner"}).put({owner:"guest", started:true});
      db.createObjectStore("pageEpoch", {keyPath:"id"}).put({id:"pages", revision:7});
    };
    await new Promise<void>((resolve, reject) => {
      open.onsuccess = () => {open.result.close(); resolve();};
      open.onerror = () => reject(open.error);
    });
  }, version);
  if (version === 60) {
    // A failed copy must leave the original available for the next load.
    await page.evaluate(() => sessionStorage.setItem("fail-library-copy", "1"));
    await page.addInitScript(() => {
      const original = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (...args) {
        if (this.transaction.db.name === "islamdb" && this.name === "notes" && sessionStorage.getItem("fail-library-copy")) {
          sessionStorage.setItem("library-copy-attempted", "1");
          throw new DOMException("Simulated quota failure", "QuotaExceededError");
        }
        return original.apply(this, args);
      };
    });
    await page.goto("/about");
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("library-copy-attempted"))).toBe("1");
    await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map(db => db.name))).toContain("islamdb-study");
    const copied = await page.evaluate(async () => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("islamdb");
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        const request = database.transaction("pages").objectStore("pages").count("/fixture/old-row");
        return await new Promise<number>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      } finally { database.close(); }
    });
    expect(copied).toBe(0);
    await page.evaluate(() => sessionStorage.removeItem("fail-library-copy"));
  }
  await page.goto("/about");
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("islamdb");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    try {
      const tx = db.transaction(["pages", "notes", "reviews", "notebookStarts", "pageEpoch"]);
      const count = (store: string, key?: IDBValidKey) => new Promise<number>((resolve, reject) => {
        const request = tx.objectStore(store).count(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return await Promise.all([db.version, tx.objectStore("pages").indexNames.contains("contentPolicy"),
        count("pages", "/fixture/old-row"), count("notes"), count("reviews", "example"), count("notebookStarts", "guest"), count("pageEpoch", "pages")]);
    } finally { db.close(); }
  })).toEqual([60, true, version >= 50 ? 1 : 0, 70, 1, 1, 1]);
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map(db => db.name))).not.toContain("islamdb-study");
});

for (const status of [200, 204, 304, 401, 403, 404, 410]) test("a cache withdrawal removes the stored menu on HTTP " + status, async ({page}) => {
  const path = "/reader/shell/menu";
  const menu = page.waitForResponse(response => new URL(response.url()).pathname.endsWith(path));
  await page.goto("/about");
  await menu;
  async function stored(expire = false) {
    return page.evaluate(async ({path, expire}) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("islamdb");
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        const tx = db.transaction("pages", expire ? "readwrite" : "readonly");
        const store = tx.objectStore("pages");
        const get = store.get(path);
        get.onsuccess = () => {
          if (expire && get.result) store.put({...get.result, expires:0});
        };
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
        });
        return Boolean(get.result);
      } finally { db.close(); }
    }, {path, expire});
  }
  await expect.poll(() => stored(true)).toBe(true);
  let requests = 0;
  await page.route("**/api/v1" + path, route => {
    requests++;
    return route.fulfill({
      status, headers:{"Cache-Control":"private, no-store", "X-Reader-Retention":"static"},
      ...(status === 200 ? {json:[]} : {}),
      ...(status === 403 ? {body:"Forbidden", contentType:"text/plain"} : {}),
      ...(status === 401 ? {body:"null", contentType:"application/json"} : {}),
    });
  });
  await page.reload();
  await expect.poll(() => stored()).toBe(false);
  expect(requests).toBe(1);
});
