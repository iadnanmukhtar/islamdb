import { expect, test } from "@playwright/test";

const routes = {
  static: [
    ...["masthead", "menu", "search_control", "dock", "footer"].map(part => "/reader/shell/" + part),
    ...["hadith", "history", "sharh", "tafsir", "translation", "mushaf"].map(collection => "/catalog/" + collection),
    "/search/filters", "/library/shelves", "/pages/bukhari", "/hadith-toc", "/reader/hadith/bukhari/outline",
    "/reader/quran/drawer", "/reader/quran/contents", "/reader/quran/navigation", "/pages/quran:1:1",
    "/reader/quran/script/indo-pak?surah=1", "/reader/quran/text/uthmani/28", "/reader/quran/page-data/604",
    "/reader/quran/script/warsh?refs=1:1", "/pages/quran/en-saheeh-intl/quran:1:1", "/pages/quran:1:1-7",
    "/reader/quran/page-data/1", "/reader/quran/page-batch/1,2", "/pages/quran/1", "/reader/quran/audio/1/1",
    "/proxy/quran-audio/passage?s=1&from=1&to=2", "/library/articles", "/blog/archive/cards",
    "/reader/quran/settings/translations", "/reader/quran/settings/tafsirs", "/pages/books?type=hadith&limit=2",
  ],
  daily: ["/sunnah"],
  lru: ["/search/suggestions?q=mercy&area=quran", "/search?view=results&q=mercy", "/pages/bukhari:1", "/blog/archive/cards?offset=10", "/pages/books?type=hadith&offset=99999", "/pages/quran/en-pickthall/quran:1:1"],
};
for (const [retention, paths] of Object.entries(routes)) {
  test(retention + " API responses validate without sending a second body", async ({request}) => {
    for (const path of paths) await test.step(path, async () => {
      const url = "/api/v1" + path;
      const first = await request.get(url);
      expect(first.status()).toBe(200);
      const headers = first.headers();
      expect(headers["x-reader-retention"]).toBe(retention);
      expect(headers["cache-control"]).toContain(retention === "lru" ? "max-age=3600" : "no-cache");
      expect(headers["content-type"]).toContain("application/json");
      expect(headers.etag).toBeTruthy();
      const next = await request.get(url, {headers: {"If-None-Match": headers.etag, "Cache-Control": "max-age=0"}});
      expect(next.status()).toBe(304);
      expect(next.headers().etag).toBe(headers.etag);
      expect((await next.body()).length).toBe(0);
    });
  });
}

test("private, random and invalid API reads bypass storage", async ({request}) => {
  const cases: [string, number][] = [
    ["/pages/settings", 200], ["/pages/bookmarks", 200], ["/pages/quran/review", 200], ["/blog/archive", 200],
    ["/sunnah?another=1", 200], ["/reader/shell/unknown", 404], ["/pages/books?type=unknown", 400],
    ["/reader/quran/page-batch/1,2,3,4,5,6", 400],
  ];
  for (const [path, status] of cases) await test.step(path, async () => {
    const response = await request.get("/api/v1" + path);
    expect(response.status()).toBe(status);
    expect(response.headers()["cache-control"]).toContain("no-store");
  });
});

test("anonymous documents reuse server HTML while account, editor and flush reads bypass it", async ({request}) => {
  await request.get("/about");
  const warm = await request.get("/about");
  expect(warm.headers()["cache-control"]).toContain("max-age=3600");
  expect(warm.headers()["x-reader-html-cache"]).toBe("hit");
  for (const [url, headers] of [
    ["/about", {Cookie: "editMode=1"}],
    ["/about", {Authorization: "Bearer local-test"}],
    ["/about?flush=1", {}],
    ["/settings", {}],
  ] as [string, Record<string, string>][]) {
    const response = await request.get(url, {headers});
    expect(response.status()).toBe(200);
    expect(response.headers()["x-reader-html-cache"]).toBeUndefined();
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});

test("public Blog cards and private interaction state agree on post identity", async ({request}) => {
  const latest = await (await request.get("/api/v1/library/articles")).json();
  const cards = await (await request.get("/api/v1/blog/archive/cards")).json();
  expect(latest.articles).toHaveLength(10);
  expect(cards.items).toHaveLength(10);
  const ids = cards.items.map((item: {id: string}) => String(item.id));
  const state = await request.get("/api/v1/community/blog-feed-state?ids=" + ids.join(","));
  expect(state.status()).toBe(200);
  expect(state.headers()["cache-control"]).toContain("no-store");
  const interactions = (await state.json()).items;
  expect(interactions.map((item: {id: string}) => String(item.id)).sort()).toEqual([...ids].sort());
  for (const field of ["liked", "disliked", "reposted"]) {
    expect(cards.items.every((item: object) => !(field in item))).toBe(true);
    expect(interactions.every((item: object) => field in item)).toBe(true);
  }
});
