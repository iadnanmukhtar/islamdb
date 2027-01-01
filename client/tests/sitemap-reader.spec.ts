import { expect, test } from "@playwright/test";

test("book sitemaps list the introduction chapter and its numbered articles in reading order", async ({ request }) => {
  for (const [key, base, count] of [
    ["1", "/hisn", 2],
    ["1", "/lulu-marjan", 1],
    ["2", "/quran/yusuf-ali", 1],
    ["tafsir-easy-tajwid", "/quran/tafsir/easy-tajwid", 1],
    ["sharh-sharh-hisn", "/sharh/sharh-hisn", 11],
  ] as const) {
    const response = await request.get("/sitemap-" + key + ".txt");
    expect(response.status()).toBe(200);
    const paths = (await response.text()).trim().split("\n").map(line => new URL(line).pathname);
    const chapter = base + "/introduction";
    expect(paths.filter(path => path.startsWith(chapter))).toEqual([
      chapter, ...Array.from({ length: count }, (_, i) => chapter + "/" + (i + 1)),
    ]);
  }
});

test("section and virtual sitemaps list each readable destination once", async ({ request }) => {
  const index = await request.get("/sitemap.xml");
  expect(index.status()).toBe(200);
  const documents = (await index.text()).match(/\/sitemap-(?:sections|virtual)-\d+\.txt/g) || [];
  const paths = new Set<string>();
  for (const document of documents) {
    const response = await request.get(document, { maxRedirects: 0 });
    expect(response.status(), document).toBe(200);
    for (const line of (await response.text()).trim().split("\n")) {
      const path = new URL(line).pathname;
      if (paths.has(path)) throw new Error("Duplicate sitemap entry " + path);
      paths.add(path);
    }
  }

  for (const [chapter, target, final = target] of [
    ["/bukhari/1", "/bukhari/1/1"],
    ["/muslim/0", "/muslim/0/1"],
    ["/suyuti/31", "/suyuti/31.01", "/suyuti/31.01/2"],
    ["/suyuti/31.01", "/suyuti/31.01/2"],
  ]) {
    expect(paths.has(chapter), chapter).toBe(false);
    expect(paths.has(final), final).toBe(true);
    const redirect = await request.get(chapter, { maxRedirects: 0 });
    expect(redirect.status()).toBe(301);
    expect(new URL(redirect.headers().location, redirect.url()).pathname).toBe(target);
  }
  for (const path of ["/riyad:123", "/riyad:1691a", "/riyad:254a"]) {
    expect(paths.has(path), path).toBe(true);
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(200);
  }
  for (const path of ["/ibnrajab50:441", "/riyad:2171", "/riyad:1691", "/riyad:254"])
    expect(paths.has(path), path).toBe(false);

  // Each printed number has two wordings, in the order given in Riyad.
  for (const [num, source] of [["139a", "1417"], ["139b", "7512"], ["264a", "4539"], ["264b", "1479"]]) {
    const path = "/riyad:" + num;
    expect(paths.has(path), path).toBe(true);
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(await response.text(), path).toContain('href="/bukhari:' + source + '"');
  }
  for (const path of ["/riyad:139a1", "/riyad:264b1"]) {
    expect(paths.has(path), path).toBe(false);
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
  }
});

test("virtual report navigation skips empty aliases and repeated numbers in both directions", async ({ request }) => {
  for (const [from, to] of [
    ["riyad:111", "riyad:112"],
    ["riyad:217", "riyad:218"],
    ["riyad:139a", "riyad:139b"],
    ["riyad:139b", "riyad:140"],
    ["riyad:264a", "riyad:264b"],
    ["riyad:264b", "riyad:265"],
    ["riyad:253", "riyad:254a"],
    ["ibnrajab50:43-2", "ibnrajab50:44a"],
  ]) {
    for (const [source, rel, target] of [[from, "next", to], [to, "prev", from]]) {
      const response = await request.get("/" + source, {maxRedirects: 0});
      expect(response.status(), source).toBe(200);
      expect((await response.text()).match(/rel="(?:prev|next)" href="[^"]+"/g), source)
        .toContain('rel="' + rel + '" href="/' + target + '"');
    }
  }
});

test("History passages and grouped Sirah readings use their own sitemap destinations", async ({ request, baseURL, page }) => {
  const history = await request.get("/sitemap-history.txt");
  expect(history.status()).toBe(200);
  const paths = (await history.text()).trim().split("\n");
  expect(new Set(paths).size).toBe(paths.length);
  expect(paths.some(path => /\/(ibnhisham|yqsirah):/.test(path))).toBe(false);
  const updates = await request.get("/sitemap-updates.xml");
  expect(updates.status()).toBe(200);
  expect(await updates.text()).not.toMatch(/\/(ibnhisham|yqsirah):/);
  for (const [ref, section] of [
    ["history:2174", "/history/4/1?o=50"], ["history:5763", "/history/5/404"], ["history:5757", "/history/5/403"],
    ["history:466", "/history/2/1?o=50"], ["history:734", "/history/2?passage=734"],
    ["ibnhisham:1", "/ibnhisham/1/1"], ["ibnhisham:275", "/ibnhisham/10"],
    ["ibnhisham:397", "/ibnhisham/19?o=50"], ["yqsirah:1", "/yqsirah/1/1"],
  ]) {
    const canonical = ref.startsWith("history:") ? "/" + ref : section;
    expect(paths).toContain(baseURL + section);
    expect(paths).toContain(baseURL + canonical);
    const response = await request.get("/" + ref, {maxRedirects: 0});
    expect(response.status(), ref).toBe(200);
    const html = await response.text();
    expect(html, ref).toContain('rel="canonical" href="' + baseURL + canonical + '"');
    expect(html, ref).toContain('property="og:url" content="' + baseURL + canonical + '"');
    expect(html, ref).toContain('id="' + ref.split(":")[1] + '"');
  }
  await page.goto("/history:734");
  await expect(page.locator('article[id="734"]')).toBeInViewport();
  await expect(page).toHaveURL(baseURL + "/history:734");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + "/history:734");
  await expect(page.locator('.chapter-breadcrumbs [lang="en"] a').first()).toHaveAttribute("href", "/history/2?passage=734#734");
});
