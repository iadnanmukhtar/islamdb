import { test, expect } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("search results preserve bilingual rows, reader actions and the active filters", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/?q=test&b=bukhari&limit=8");
  await expect(page.locator("html[data-reader-starting]")).toHaveCount(0);
  const rail = page.getByRole("complementary", { name: "Search filters" });
  await expect(
    rail.getByRole("button", { name: "Search filters" }),
  ).toBeHidden();
  const row = page.locator(".search-result").first();
  await expect(
    row.locator(".search-result-reference a").first(),
  ).toHaveAttribute("href", /^\/bukhari:/);
  await expect(row.locator('section[lang="ar"]')).toBeVisible();
  await page.getByRole("button", { name: "Hide Arabic", exact: true }).click();
  await expect(row.locator('section[lang="ar"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Show Arabic", exact: true }).click();
  await row.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByRole("dialog").last()).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Load more results" })
    .scrollIntoViewIfNeeded();
  await expect
    .poll(() => page.locator(".search-result").count())
    .toBeGreaterThan(8);
  await rail.getByRole("searchbox").fill("Muslim");
  await rail.getByRole("checkbox", { name: "Muslim", exact: true }).check();
  await expect
    .poll(() => new URL(page.url()).searchParams.getAll("b"))
    .toEqual(["bukhari", "muslim"]);
  await page
    .getByRole("button", { name: "Remove Bukhari filter", exact: true })
    .click();
  await expect(
    row.locator(".search-result-reference a").first(),
  ).toHaveAttribute("href", /^\/muslim:/);
});

test("phone Quran results retain canonical order, edition links and inline verse endings", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/quran?q=test&b=translations&limit=6", { waitUntil: "networkidle" });
  const rail = page.getByRole("complementary", { name: "Search filters" });
  await rail.getByRole("button", { name: "Search filters" }).click();
  await expect(
    rail.getByRole("checkbox", { name: "Translation", exact: true }),
  ).toBeChecked();
  await rail.getByRole("button", { name: "Search filters" }).click();
  await page.getByRole("link", { name: "Quran order" }).click();
  await expect(page.getByRole("link", { name: "Quran order" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const rows = page.locator(".search-result");
  await expect(rows.first()).toHaveAttribute("data-result-kind", "translation");
  const hrefs = await rows
    .locator(".search-result-reference:first-child a:first-child")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href")!));
  const positions = hrefs
    .map((h) => h.match(/quran:(\d+):(\d+)/)!)
    .map((m) => +m[1] * 1000 + +m[2]);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  const ayahs = rows.first().locator(".search-result-ayahs");
  await expect(ayahs).toContainText(/۝[٠-٩]+/);
  await expect(ayahs.locator("button, a, [tabindex], [role=menu], [aria-haspopup]")).toHaveCount(0);
  const link = rows.first().locator(".search-result-reference a").first();
  await expect(link).toHaveText(/ · .+ \d+:\d+/);
  const href = await link.getAttribute("href");
  await link.click();
  await expect(page).toHaveURL(new URL(href!, page.url()).href);
  await page.goBack();
  await expect(page.getByRole("link", { name: "Quran order" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("empty searches keep edit and clear controls available", async ({
  page,
}) => {
  await page.goto("/?q=xzxzqvnevermatching&b=blog");
  await expect(page.locator("html[data-reader-starting]")).toHaveCount(0);
  await expect(page.getByText("No matching records.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit search" })).toBeVisible();
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await expect(page).toHaveURL(/\/?\?q=xzxzqvnevermatching$/);
});

test("an Arabic-only excerpt spans both bilingual titles", async ({page}) => {
  await page.setViewportSize({width:1280,height:850});
  await page.goto("/?b=tirmidhi-mubarakfuri&limit=3&q=" + encodeURIComponent("الأمثل فالأمثل"));
  const row = page.locator(".search-result").filter({has:page.locator('a[href="/sharh/tirmidhi-mubarakfuri/tirmidhi:2398"]')}).first();
  const english = row.locator('section[lang="en"]');
  const arabic = row.locator('section[lang="ar"]');
  await expect(english.locator("h2")).toContainText("Tuḥfat");
  await expect(english.locator(".search-result-excerpt")).toHaveCount(0);
  const excerpt = row.locator('.search-result-full-body[lang="ar"] .search-result-excerpt');
  await expect(excerpt).toBeVisible();
  expect((await excerpt.boundingBox())!.width).toBeCloseTo((await row.locator(".search-result-columns").boundingBox())!.width, 0);
  await expect(excerpt).toHaveCSS("direction","rtl");
  const left = await english.boundingBox();
  const right = await arabic.boundingBox();
  expect(right!.x).toBeGreaterThanOrEqual(left!.x + left!.width);
  await page.setViewportSize({width:390,height:844});
  expect((await arabic.boundingBox())!.y).toBeGreaterThan((await english.boundingBox())!.y);
  await expect(arabic).toHaveCSS("direction","rtl");
});

test("an English-only excerpt spans both bilingual titles", async ({page}) => {
  await page.setViewportSize({width:1280,height:850});
  await page.goto("/?b=shamail-kandhlawi&limit=3&q=medium+stature");
  const row = page.locator(".search-result").filter({has:page.locator('a[href="/sharh/shamail-kandhlawi/shamail:1"]')}).first();
  await expect(row.locator('section[lang="ar"] h2')).toBeVisible();
  const excerpt = row.locator('.search-result-full-body[lang="en"] .search-result-excerpt');
  await expect(excerpt).toBeVisible();
  expect((await excerpt.boundingBox())!.width).toBeCloseTo((await row.locator(".search-result-columns").boundingBox())!.width, 0);
});

test("Quran previews keep complete verses and hadith previews stay compact unless matched", async ({page}) => {
  for (const width of [1280,390]) {
    await page.setViewportSize({width,height:850});
    for (const [path,alias,q,reference,matched] of [
      ["/quran","tafsir=qurtubi","وهي مكية كلها في قول الحسن","/quran/tafsir/qurtubi/quran:29:1-3",false],
      ["/quran","tafsir=qurtubi","يفتنون","/quran/tafsir/qurtubi/quran:29:1-3",true],
      ["/","b=tirmidhi-mubarakfuri","الأمثل فالأمثل","/sharh/tirmidhi-mubarakfuri/tirmidhi:2398",true],
      ["/","b=tirmidhi-mubarakfuri","الأمثل فالأمثل","/sharh/tirmidhi-mubarakfuri/tirmidhi:2350",false],
    ] as const) {
      await page.goto(path+"?"+alias+"&limit=10&q="+encodeURIComponent(q));
      const row = page.locator(".search-result").filter({has:page.locator('a[href="'+reference+'"]')}).first();
      const preview = row.locator(".search-result-source-preview");
      await expect(preview).toBeVisible();
      await expect(preview.locator("button, a")).toHaveCount(0);
      if (matched) await expect(preview.locator("mark").first()).toBeVisible();
      if (path === "/quran") {
        await expect(preview).toHaveCSS("font-family", /Hafs/);
        await expect(preview.locator(".quran-ayah-end-marker")).toHaveText(["۝١", "۝٢", "۝٣"]);
        await expect(row.locator(".search-result-source-reference").first()).toContainText(/[^\s(]+ ٢٩:١-٣/);
      } else if (!matched) {
        await expect(preview).toHaveCSS("text-overflow","ellipsis");
        expect(await preview.evaluate(el => el.clientHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)))).toBe(true);
      }
      await expect(row.locator(".search-result-excerpt").first()).toBeVisible();
    }
  }
});

test("a translated Sharh title cannot hide the only available commentary", async ({page}) => {
  for (const [query, language, hide] of [
    ["الأمثل فالأمثل", "ar", "Arabic"],
    ["mercy", "en", "English"],
  ]) {
    await page.goto("/?b=sharh&q=" + encodeURIComponent(query));
    const body = page.locator('.search-result[data-result-kind="sharh"] .search-result-full-body[lang="' + language + '"]').first();
    await expect(body).toBeVisible();
    const original = await body.innerText();
    await page.getByRole("button", {name:"Hide " + hide, exact:true}).click();
    await expect(body).toBeVisible();
    await expect(body).toHaveText(original);

  }
});

test("Sharh and Tafsir link separately to the commentary and its source", async ({page}) => {
  const cases = [
    ["/?b=tirmidhi-mubarakfuri&q=الأمثل+فالأمثل", "/sharh/tirmidhi-mubarakfuri/tirmidhi:2398", "/tirmidhi:2398", /ترمذي/u, "٢٣٩٨"],
    ["/quran?tafsir=qurtubi&q=وهي+مكية+كلها+في+قول+الحسن", "/quran/tafsir/qurtubi/quran:29:1-3", "/quran:29:1-3", /العنكبوت/u, "٢٩:١-٣"],
  ] as const;
  for (const [url, commentary, source, book, number] of cases) {
    await page.goto(url);
    const row = page.locator(".search-result").filter({has:page.locator('a[href="'+commentary+'"]')}).first();
    const links = row.locator('section[lang="ar"] .search-result-reference a');
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveAttribute("href",commentary);
    await expect(links.last()).toHaveAttribute("href",source);
    const label = (await links.last().innerText()).normalize("NFD").replace(/\p{M}/gu,"");
    expect(label).toMatch(/^\(.+\)$/);
    expect(label).toMatch(book);
    expect(label).toContain(number);
  }
});

test("Tantawi shows the quoted wording and Back restores the search position", async ({page}) => {
  const query = "فَإِنْ كَانَ فِي دِينِهِ صُلْبًا اشْتَدَّ بَلاَؤُهُ";
  await page.goto("/?b=sharh&b=tafsir&limit=6&q=" + encodeURIComponent(query));
  const results = page.locator(".search-result");
  const tantawi = results.filter({has: page.locator('a[href="/quran/tafsir/wasit/quran:3:186"]')}).first();
  const excerpt = await tantawi.locator(".search-result-excerpt").innerText();
  expect(excerpt.replace(/\p{M}/gu, "")).toMatch(/كان دينه صلبا اشتد بلاؤه/);
  for (const link of [tantawi.locator(".search-result-reference a").first(), results.nth(7).locator(".search-result-reference a").first()]) {
    if (!(await link.count())) await page.getByRole("button", {name:"Load more results"}).click();
    await link.evaluate(el => el.scrollIntoView({block:"center", behavior:"instant"}));
    const top = await link.evaluate(el => el.getBoundingClientRect().top);
    const destination = await link.getAttribute("href");
    await link.click();
    await expect(page).toHaveURL(url => url.pathname === destination);
    await page.goBack();
    await expect.poll(async () => Math.abs((await link.boundingBox({timeout:3000}))!.y - top)).toBeLessThan(3);
  }
});

test("Ibn Kathir results show only English and Arabic commentary", async ({page}) => {
  const query = encodeURIComponent("فإن كان في دينه صلبا اشتد بلاؤه");
  await page.goto("/quran?tafsir=ibn-kathir&q=" + query);
  const result = page.locator(".search-result").filter({
    has: page.locator('a[href="/quran/tafsir/ibn-kathir/quran:21:83-84"]'),
  });
  await expect(result.locator("section[lang]")).toHaveCount(2);
  await expect(result.locator('section[lang="en"] .search-result-excerpt')).toBeVisible();
  await expect(result.locator('section[lang="ar"] .search-result-excerpt')).toBeVisible();
});

test("additional languages cannot appear in matched excerpts or source previews", async ({page}) => {
  await page.route("**/api/v1/search?**", async route => {
    if (!new URL(route.request().url()).searchParams.has("offset")) return route.continue();
    const fragments = ["fr", "fa", "ur"].map(lang => ({lang, html: `Hidden ${lang} match`, matched: true}));
    await route.fulfill({json: {items: [{
      id: "mixed", corpus: "tafsir", book: "Mixed edition", url: "/mixed", ayahs: [],
      fragments: [...fragments, {lang: "en", html: "English commentary"}],
      sourcePreviews: [...fragments, {lang: "ar", html: "النص العربي"}],
    }], total: 9, nextOffset: null, previousOffset: 0}});
  });
  await page.goto("/?q=test&b=bukhari&limit=8");
  await page.getByRole("button", {name:"Load more results"}).scrollIntoViewIfNeeded();
  const row = page.locator(".search-result").filter({hasText: "Mixed edition"});
  await expect(row.locator(".search-result-excerpt")).toHaveText("English commentary");
  await expect(row.locator(".search-result-source-preview")).toHaveText("النص العربي");
  await expect(row).not.toContainText("Hidden");
});

test("combined search counts and pagination stop at 1,000 results", async ({request}) => {
  for (const sort of ["relevance", "canonical"]) {
    const url = "/api/v1/search?view=results&area=quran&q=the&limit=2&sort=" + sort;
    for (const [offset, expected] of [[998, 2], [999, 1], [1000, 0]]) {
      const response = await request.get(url + "&offset=" + offset);
      expect(response.ok()).toBe(true);
      const result = await response.json();
      expect(result.total).toBe(1000);
      expect(result.items).toHaveLength(expected);
      expect(result.nextOffset).toBeNull();
    }
  }
});

for (const [path, width] of [["/", 1280], ["/quran", 390]] as const) {
  test(`failed search can be edited and retried at ${path}`, async ({ page }) => {
    await page.setViewportSize({width, height: 850});
    let fail = true;
    const requests: string[] = [];
    await page.route(/\/search\?.*view=results/, route => {
      requests.push(route.request().url());
      return fail ? route.fulfill({status: 503, body: "Service unavailable"}) :
        route.fulfill({json: {items: [], total: 0, nextOffset: null}});
    });
    // Keep Quran edits on this route so the browser intercepts the retry request.
    await page.goto(path + "?q=mercy&limit=invalid" + (path === "/quran" ? "&mode=study" : ""));
    await expect(page.locator("html[data-reader-starting]")).toHaveCount(0);
    const heading = page.getByRole("heading", {name: "Search is temporarily unavailable"});
    await expect(heading).toBeVisible();
    await page.getByRole("button", {name: "Edit search"}).click();
    const dialog = page.getByRole("dialog", {name: "Search the library"});
    await expect(dialog.getByRole("searchbox", {name: "Search the library"})).toHaveValue("mercy");
    const input = dialog.getByRole("searchbox", {name: "Search the library"});
    await input.fill("patience");
    await input.press("Enter");
    await expect.poll(() => requests.length).toBe(1);
    await expect(page).toHaveURL(/q=patience/);
    await expect(heading).toBeVisible();
    fail = false;
    await page.getByRole("button", {name: "Try again"}).click();
    await expect(page.getByText("No matching records.")).toBeVisible();
    expect(requests).toEqual([requests[0], requests[0]]);
  });
}

test("general Quran search includes surah introductions without widening narrower filters", async ({ request }) => {
  const phrase = encodeURIComponent("ومحورها إثبات وحدانية الله");
  const target = "/quran/112/introduction";
  async function urls(scope: string) {
    const response = await request.get("/api/v1/search" + scope + "&q=" + phrase);
    expect(response.ok()).toBe(true);
    const { items } = await response.json();
    return items.map((item: { url: string }) => item.url);
  }
  for (const scope of ["?b=quran", "?view=results&area=quran", "?view=results&b=quran",
    "/suggestions?area=quran&b=quran&part=index"]) {
    expect(await urls(scope)).toContain(target);
  }
  for (const scope of ["?view=results&b=translations", "?b=quran&corpus=quran"]) {
    expect(await urls(scope)).not.toContain(target);
  }
  const sorted = (await urls("?view=results&area=quran&b=quran&sort=canonical&limit=100"))
    .filter((url: string) => /^\/quran\/\d+\/introduction$/.test(url))
    .map((url: string) => Number(url.split("/")[2]));
  expect(sorted).toContain(112);
  expect(sorted).toEqual([...sorted].sort((a, b) => a - b));
});

for (const [path, width] of [["/quran", 390], ["/", 320]] as const) {
  test("mobile filters stay below the header at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 640 });
    await page.goto(path + "?q=mercy&b=tafsir");
    const toggle = page.locator(".search-results-filter-toggle");
    const panel = page.locator(".search-results-filter-list");
    await expect(page.locator(".search-result").first()).toBeVisible();
    await expect(toggle.locator(".badge")).toHaveText("1");
    const gap = await toggle.evaluate(el => {
      const badge = el.querySelector(".badge")!.getBoundingClientRect();
      const chevron = el.querySelector(".bi-chevron-down")!.getBoundingClientRect();
      return chevron.left - badge.right;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(16);
    await expect(panel).toBeHidden();
    const pinned = () => expect.poll(() => toggle.evaluate(el => {
      const top = el.getBoundingClientRect().top;
      return Math.abs(top - document.querySelector(".ux-masthead")!.getBoundingClientRect().bottom);
    })).toBeLessThan(10);
    await page.evaluate(() => window.scrollTo(0, 900));
    await pinned();
    await page.screenshot({ path: info.outputPath("closed.png") });
    await toggle.click();
    await expect(panel).toBeVisible();
    await expect(panel.locator("summary:visible > span:first-child")).toHaveText([
      "Ayah Study", "Tafsir Book Groups", "Tafsir Books",
    ]);
    await page.evaluate(() => window.scrollBy(0, 350));
    await pinned();
    await page.screenshot({ path: info.outputPath("open.png") });
    await panel.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(panel.locator("summary").last()).toBeInViewport();
    await pinned();
    await toggle.click();
    await expect(panel).toBeHidden();
    await pinned();
  });
}

test("Quran hits use bilingual surah references and one numbered ending", async ({ page }) => {
  await page.goto("/quran?q=نستعين&b=quran");
  const row = page.locator('[data-result-kind="quran"]').filter({has: page.locator('a[href="/quran:1:5"]')}).first();
  await expect(row.locator(".search-result-reference a")).toHaveText(["al-Fātiḥah 1:5", /ف.*ت.*ح.*ة ١:٥/]);
  await expect(row.locator(".quran-ayah-end-marker")).toHaveText(["۝٥"]);
});
