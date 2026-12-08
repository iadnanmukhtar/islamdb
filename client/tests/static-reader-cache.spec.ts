import { expect, test } from "@playwright/test";

test("browser storage retains Quran metadata and the drawer when ordinary pages exceed their budget", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran");
  async function counts() {
    return page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("islamdb-study");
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
          metadata: rows.some(row => row.key === "/reader/quran/contents" && row.retention === "static"),
          drawer: rows.some(row => row.key === "/reader/quran/drawer" && row.retention === "static"),
          bounded: rows.filter(row => row.retention === "lru").length,
        };
      } finally { db.close(); }
    });
  }
  await expect.poll(async () => (await counts()).metadata).toBe(true);
  await page.locator('button[aria-controls="quran-navigation-rail"]:visible').first().click();
  await expect.poll(async () => (await counts()).drawer).toBe(true);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>(resolve => {
      const request = indexedDB.open("islamdb-study");
      request.onsuccess = () => resolve(request.result);
    });
    try {
      const tx = db.transaction("pages", "readwrite");
      const pages = tx.objectStore("pages");
      for (let i = 0; i <= 5000; i++)
        pages.put({key:"fixture/" + i, retention:"lru", data:{}, used:i, expires:0});
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    } finally { db.close(); }
  });
  await page.goto("/quran/page/2");
  await expect.poll(counts).toEqual({metadata:true, drawer:true, bounded:5000});
});
