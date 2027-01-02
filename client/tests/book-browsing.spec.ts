import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const [alias, query, href] of [
  ["history", "heavens", "/history/1/1"],
  ["bukhari", "revelation", "/bukhari/1/1"],
]) {
  test(
    alias + " restores the filtered, expanded contents entry after reading",
    async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/" + alias);
      await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
      const toggle = page.getByRole("button", {
        name: "Show sections for chapter 1",
        exact: true,
      });
      await toggle.click();
      await page.getByRole("button", { name: "Book details" }).click();
      await page.getByRole("button", { name: "Filter chapter table" }).click();
      const search = page.getByRole("searchbox", {
        name: "Filter chapter table",
      });
      await search.fill("unmatched chapter title zzz");
      await expect(page.getByText("No matching entries.")).toBeVisible();
      await search.fill(query);
      const link = page
        .locator('tr[data-level="2"] a[href="' + href + '"]')
        .first();
      await link.click();
      await expect(page.locator(".chapter-stream")).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(new RegExp("/" + alias + "$"));
      await expect(search).toHaveValue(query);
      await expect(
        page.getByRole("button", { name: "Book details" }),
      ).toHaveAttribute("aria-expanded", "true");
      await page.getByRole("button", { name: "Clear search" }).click();
      await expect(
        page.getByRole("button", {
          name: "Hide sections for chapter 1",
          exact: true,
        }),
      ).toBeVisible();
      await page.goForward();
      await expect(page).toHaveURL(new RegExp(href + "$"));
      await expect(page.locator(".chapter-stream")).toBeVisible();
    },
  );
}
test("history pagination appends the correct records after explicit Previous navigation", async ({
  page,
}) => {
  const first = "/history/2/1",
    second = first + "?o=50";
  await page.goto(second);
  const chunk = page.locator('[data-section-url="' + second + '"]');
  await expect(chunk.locator("article.hadith-record").first()).toHaveAttribute(
    "id",
    "466",
  );
  await expect(chunk.locator("article.hadith-record").last()).toHaveAttribute(
    "id",
    "515",
  );
  await page
    .locator(".reading-dock")
    .getByRole("link", { name: "Previous page" })
    .click();
  const previous = page.locator('[data-section-url="/history/2/1?o=0"]');
  await expect(
    previous.locator("article.hadith-record").first(),
  ).toHaveAttribute("id", "416");
  await previous
    .locator("article.hadith-record")
    .last()
    .scrollIntoViewIfNeeded();
  await expect(
    page
      .locator('[data-section-url="' + second + '"] article.hadith-record')
      .first(),
  ).toBeAttached();
  await page
    .locator('[data-section-url="' + second + '"]')
    .evaluate((el) => el.scrollIntoView());
  await expect(page).toHaveURL(/\/history\/2\/1\?o=50$/);
  await expect(page.locator('article.hadith-record[id="466"]')).toHaveCount(1);
});
test("chapter outline failure is retryable in place", async ({ page }) => {
  await page.route("**/api/v1/reader/hadith/history/outline/1", (route) =>
    route.fulfill({ status: 503, json: { error: "unavailable" } }),
  );
  await page.goto("/history");
  await page
    .getByRole("button", { name: "Show sections for chapter 1", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Sections could not load",
  );
  await page.unroute("**/api/v1/reader/hadith/history/outline/1");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.locator('tr[data-level="3"] a[href="/history:9"]').first(),
  ).toBeVisible();
});

test("numeric links to authored introductions lead to the article and its first reading link", async ({ page }) => {
  for (const [alias, section, target] of [
    ["mishkat", 0, "1/1"], ["riyad", 1, "0.01"], ["lulu-marjan", 2, "0/1"], ["shuab", 14, "0/1"],
  ]) {
    await page.goto(`/${alias}/0/${section}`);
    await expect(page).toHaveURL(`/${alias}/introduction/1`);
    await expect(page.locator(`main.book-introduction #article-1`)).toBeVisible();
    const href = `/${alias}/${target}`;
    const intro = page.locator("main.book-introduction");
    const chapter = intro.locator(`[data-section-url="${href}"]`);
    await expect(intro.getByLabel("Introduction headings").locator(`a[href="${href}"]`)).toBeAttached();
    await expect(page.getByRole("link", { name: "Next page", exact: true })).toHaveAttribute("href", href);
    await page.goto(`/${alias}/introduction`);
    await expect(intro.locator("[data-reader-next]")).toHaveAttribute("href", href);
    await page.evaluate(() => document.fonts.ready);
    await intro.locator("[data-reader-next]").evaluate(el => el.parentElement!.scrollIntoView({behavior:"instant"}));
    await expect(chapter).toBeAttached({ timeout: 10000 });
    await chapter.evaluate(el => el.scrollIntoView({ behavior: "instant" }));
    await expect(page).toHaveURL(href);
    await expect(chapter.locator("article.hadith-record").first()).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(page).toHaveURL(`/${alias}/introduction`);
    await expect(page).toHaveTitle(/Introduction/);
  }
});

test("an authored introduction and a readable chapter zero have separate destinations", async ({
  page,
}) => {
  await page.goto("/lulu-marjan");
  await expect(page.locator("#toc-details-toggle")).toHaveAttribute("aria-expanded", "false");
  const table = page.locator(".hadith-contents-table");
  await expect(
    table.getByRole("link", { name: "Introduction", exact: true }),
  ).toHaveAttribute("href", "/lulu-marjan/introduction");
  await expect(
    page.getByRole("link", { name: "Start reading" }),
  ).toHaveAttribute("href", "/lulu-marjan/0/1");
  await table
    .getByRole("button", { name: "Show sections for chapter 0", exact: true })
    .click();
  await expect(table.locator('tr[data-level="2"]')).toHaveCount(1);
  await page.goto("/lulu-marjan/0");
  await expect(page).toHaveURL(/\/lulu-marjan\/0\/1$/);
  await expect(page.locator("article.hadith-record").first()).toHaveAttribute(
    "id",
    "1",
  );
});

test("loading more contents keeps the book and active search field on screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/yqsirah");
  const main = page.locator("main.hadith-contents-layout");
  const search = main.getByRole("searchbox", { name: "Filter chapter table" });
  for (const [path, trigger] of [
    [
      "outline/25",
      () =>
        main
          .getByRole("button", {
            name: "Show sections for chapter 25",
            exact: true,
          })
          .click(),
    ],
    ["outline/children", async () => {
      await main.getByRole("button", { name: "Filter chapter table" }).click();
      await search.fill("Ta’if");
    }],
  ] as const) {
    let release!: () => void;
    const pending = new Promise<void>((r) => (release = r));
    const pattern = "**/api/v1/reader/hadith/yqsirah/" + path;
    await page.route(pattern, async (route) => {
      await pending;
      await route.continue();
    });
    const request = page.waitForRequest(pattern);
    const response = page.waitForResponse(pattern);
    await trigger();
    await request;
    try {
      await expect(main).toBeVisible();
      if (path.endsWith("children")) await expect(search).toBeFocused();
      else expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    } finally {
      release();
    }
    await response;
  }
});

test("fetching a book reminder preserves the long contents page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let release!: () => void;
  const pending = new Promise<void>((r) => (release = r));
  const pattern = "**/api/v1/library-reminder/yqsirah";
  await page.route(pattern, async (route) => {
    await pending;
    await route.fulfill({ json: {} });
  });
  await page.goto("/yqsirah");
  const request = page.waitForRequest(pattern);
  await page.locator(".book-contents-reminder").scrollIntoViewIfNeeded();
  await request;
  try {
    await expect(page.locator(".hadith-contents-table")).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(800);
  } finally {
    release();
  }
  await expect(page.getByText("No reminder available.")).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`book contents preserves filter dimensions and heading hierarchy at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:900});
    await page.goto("/bukhari");
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    const search = page.getByRole("searchbox", {name: width === 390 ? "Filter chapter table" : "Search chapters"});
    const rects = () => search.evaluate(input => [input.parentElement!, input].map(el => {
      const {width, height} = el.getBoundingClientRect();
      return [width, height];
    }));
    await expect(page.locator("#toc tr[data-chapter]")).toHaveCount(97);
    // This page follows an in-flow collection bar. A second masthead offset
    // would push both the book details and the phone search down by a full row.
    const titleGap = await page.locator("main h1").evaluate(title =>
      title.getBoundingClientRect().top - document.querySelector(".collection-nav")!.getBoundingClientRect().bottom);
    expect(titleGap).toBeGreaterThanOrEqual(0);
    expect(titleGap).toBeLessThan(28);
    const trigger = page.getByRole("button", { name: width === 390 ? "Filter chapter table" : "Search chapters" });
    await trigger.click();
    await expect(search).toBeFocused();
    const empty = await rects();
    for (const term of ["Revelation", "S65.1.1", "zzzznoheading"]) {
      await search.fill(term);
      if (term === "zzzznoheading") await expect(page.getByText("No matching entries.")).toBeVisible();
      else await expect(page.locator('#toc tr[data-level="2"], #toc tr[data-level="3"]').first()).toBeVisible();
      expect(await rects()).toEqual(empty);
      await expect(search).toBeFocused();
    }
    await page.getByRole("button", {name:"Clear search"}).click();
    await expect(trigger).toBeFocused();
    await expect(search).toBeHidden();
    const chapter = page.locator('#toc tr[data-chapter="65"]');
    await chapter.getByRole("button").click();
    const section = chapter.locator('~ tr[data-level="2"]').first();
    const sub = chapter.locator('~ tr[data-level="3"]').first();
    const en = (row: typeof chapter) => row.locator('td[lang="en"]');
    await expect(en(chapter)).toHaveCSS("font-size","15px");
    for (const row of [section, sub]) {
      await expect(en(row)).toHaveCSS("font-size","13px");
      await expect(en(row)).toHaveCSS("font-weight","400");
      await expect(row.locator('td[lang="ar"]')).toHaveCSS("direction","rtl");
    }
    const inset = (row: typeof chapter) => en(row).evaluate(el => parseFloat(getComputedStyle(el).paddingInlineStart));
    expect(await inset(sub)).toBeGreaterThan(await inset(section));
    await expect(page.getByRole("heading", {name:"Chapters", level:2,exact:true})).toBeVisible();
    await expect(page.locator("aside.book-heading-rail h2")).toHaveText("Book contents");
    const languages = page.getByRole("group",{name:"Chapter title languages"});
    await languages.getByRole("button",{name:"Hide Arabic"}).click();
    await expect(chapter.locator("[lang=ar]")).toHaveCount(0);
    await expect(en(chapter)).toHaveAttribute("colspan","2");
    await languages.getByRole("button",{name:"Hide English"}).click();
    await expect(chapter.locator("[lang=ar]")).toBeVisible();
    await languages.getByRole("button",{name:"Hide Arabic"}).click();
    await languages.getByRole("button",{name:"Show Arabic"}).click();
    await languages.getByRole("button",{name:"Hide English"}).click();
    await expect(chapter.locator("[lang=en]")).toHaveCount(0);
    await expect(chapter.locator("[lang=ar]")).toHaveAttribute("colspan","2");
    await languages.getByRole("button",{name:"Show English"}).click();
    await expect(en(chapter)).toHaveAttribute("colspan","1");
    await page.goto("/yqsirah");
    await expect(page.locator("#toc tr[data-chapter]")).toHaveCount(54);
    await expect(languages).toHaveCount(0);
    await expect(page.locator("#toc [lang=en]").first()).toHaveAttribute("colspan","2");
  });
}

test("chapter title languages and numbered history passage languages work independently", async ({ page, request }) => {
  const source = await (await request.get("/api/v1/pages/history/1/1?limit=1")).json();
  const item = source.items[0];
  await page.goto("/history");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const outline = page.getByRole("group", {name: "Chapter title languages"});
  await outline.getByRole("button", {name:"Hide English"}).click();
  const chapter = page.locator('#toc tr[data-chapter="1"]');
  await expect(chapter.locator("[lang=en]")).toHaveCount(0);
  await chapter.locator('td[lang=ar] a').click();
  const passage = page.locator('article.hadith-record[id="1"]');
  await expect(passage.getByRole("link", {name:"history:1", exact:true})).toHaveAttribute("href", "/history:1");
  const controls = page.getByRole("group", {name:"Section text languages"});
  await controls.getByRole("button", {name:"Hide Arabic"}).press("Enter");
  await expect(passage.getByText(item.title_en, {exact:true})).toBeVisible();
  await expect(passage.getByText(item.title, {exact:true})).toHaveCount(0);
  await controls.getByRole("button", {name:"Show Arabic"}).click();
  await controls.getByRole("button", {name:"Hide English"}).click();
  await expect(passage.getByText(item.title, {exact:true})).toBeVisible();
  await expect(passage.getByText(item.title_en, {exact:true})).toHaveCount(0);
  await controls.getByRole("button", {name:"Show English"}).click();
  await expect(passage.getByText(item.title_en, {exact:true})).toBeVisible();
  await page.goBack();
  await expect(outline.getByRole("button", {name:"Show English"})).toHaveAttribute("aria-pressed","false");
  await expect(chapter.locator("[lang=en]")).toHaveCount(0);
  await expect(chapter.locator("[lang=ar]")).toBeVisible();
});

test("history chapter links start at the numbered passage listed in the outline", async ({page}) => {
  await page.goto("/ibnhisham");
  for (const [chapter, first, href] of [[2, "186", "/ibnhisham/2/1"], [10, "275", "/ibnhisham/10"]] as const) {
    const row = page.locator(`#toc tr[data-chapter="${chapter}"]`);
    await expect(row.locator(".hadith-start-number")).toHaveText(first);
    const link = row.locator("a").first();
    await expect(link).toHaveAttribute("href", href);
    await link.click();
    await expect(page.locator("article.hadith-record").first()).toHaveAttribute("id", first);
    await page.goBack();
    await expect(page).toHaveURL(/\/ibnhisham$/);
  }
});

test("an English-only Sirah book reminder cites a real numbered passage from that work", async ({page}) => {
  await page.goto("/yqsirah");
  const reminder = page.locator(".book-contents-reminder");
  const pending = page.waitForResponse(response => response.url().endsWith("/api/v1/library-reminder/yqsirah"));
  await reminder.scrollIntoViewIfNeeded();
  const {item} = await (await pending).json();
  expect(item.alias).toBe("yqsirah");
  expect(item.type).toBe("sirah");
  const link = reminder.getByRole("link", {name: "yqsirah:" + item.num, exact:true});
  await expect(link).toHaveAttribute("href", "/yqsirah:" + item.num);
  await expect(reminder.locator(".passage-columns > section[lang=en]")).toBeVisible();
  await expect(reminder.locator(".passage-columns > section[lang=ar]")).toHaveCount(0);
  await expect(reminder.getByRole("group")).toHaveCount(0);
  await link.click();
  const target = page.locator('.chapter-stream article.hadith-record[id="' + item.num + '"]');
  await expect(target).toBeInViewport();
  await expect(target).toContainText(item.title_en);
});

test("book details is a keyboard disclosure with book-specific bilingual metadata", async ({ page }) => {
  await page.goto("/bukhari");
  const trigger = page.getByRole("button", {name:"Book details"});
  const panel = page.locator("#book-details");
  await expect(panel).toBeHidden();
  await trigger.press("Space");
  await expect(panel.getByText("Total ahadith: 7,276", {exact:true})).toBeVisible();
  await expect(panel.locator(".prose em").first()).toHaveCSS("font-style", "normal");
  await expect(panel.getByText("عدد الأحاديث: 7,276", {exact:true})).toHaveAttribute("dir","rtl");
  await expect(panel.getByText(/Abu Abdullah Muhammad b. Ismail al-Bukhari/).first()).toBeVisible();
  await expect(page.getByRole("link", {name:"Start reading"})).toHaveAttribute("href","/bukhari/1/1");
  await trigger.press("Enter");
  await expect(panel).toBeHidden();
  await page.goto("/yqsirah");
  await page.getByRole("button", {name:"Book details"}).click();
  await expect(panel.getByText("Total passages: 1,033", {exact:true})).toBeVisible();
  await expect(panel.getByText("عدد المقاطع: 1,033", {exact:true})).toHaveAttribute("dir","rtl");
  await expect(panel.locator(".prose a")).toHaveCount(2);
});

test("the first Space opens Book details before hydration and keeps it open through hydration", async ({ page }) => {
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => { releaseScripts = resolve; });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") await scriptsReady;
    await route.continue();
  });
  try {
    await page.goto("/bukhari", { waitUntil: "commit" });
    const summary = page.getByRole("button", { name: "Book details" });
    const body = page.locator("#book-details");
    const start = page.getByRole("link", { name: "Start reading" });
    await summary.focus();
    await page.keyboard.press("Space");
    await expect(body).toBeVisible();
    await expect(start).toHaveAttribute("href", "/bukhari/1/1");
    releaseScripts();
    await expect(summary).toHaveAttribute("aria-expanded", "true");
    await expect(body).toBeVisible();
    await summary.press("Enter");
    await expect(body).toBeHidden();
    await expect(summary).toHaveAttribute("aria-expanded", "false");
    await expect(start).toBeVisible();
  } finally {
    releaseScripts();
  }
});

test("starting hadith numbers fit on one line beside their chapter labels", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/bukhari");
    for (const [chapter, reference] of [[15, "1005"], [16, "1040"], [17, "1067"], [18, "1080"]]) {
      const row = page.locator(`#toc tr[data-chapter="${chapter}"]`);
      const cell = row.locator(".hadith-start-number");
      await expect(cell).toHaveText(String(reference));
      await expect(cell).toHaveCSS("font-size", "12px");
      expect(await cell.evaluate(el => {
        const text = document.createRange();
        text.selectNodeContents(el);
        const lines = text.getClientRects();
        return lines.length === 1 && lines[0].right <= el.getBoundingClientRect().right;
      })).toBe(true);
    }
  }
});

test("printing an Ibn Hisham chapter includes its opening and its section in order", async ({page}) => {
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto("/ibnhisham/10");
  await page.getByText("Headings", {exact:true}).click();
  await page.getByRole("button", {name: "Print book"}).click();
  const dialog = page.getByRole("dialog", {name:"Print book"});
  await dialog.getByRole("button", {name:"Print range"}).click();
  await page.emulateMedia({media:"print"});
  const output = page.locator(".book-printout");
  await expect(output.locator("article > h3")).toHaveText(["ibnhisham:275", "ibnhisham:276"]);
  await expect(output.locator("article").first().locator("h4[lang=en]")).toBeVisible();
});

test("numbered history items display Arabic and English without a translation request", async ({page}) => {
  const requests: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/content-translations/")) requests.push(request.url());
  });
  await page.goto("/history:734");
  const columns = page.locator(".hadith-record .passage-columns").first();
  await expect(columns.locator("section[lang=en]")).toBeVisible();
  await expect(columns.locator("section[lang=ar]")).toBeVisible();
  await expect(columns.locator("section[lang]:not([lang=en]):not([lang=ar])")).toHaveCount(0);
  await expect(page.getByText("Translate this passage")).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("printing the current page on a history permalink uses its chapter segment", async ({page}) => {
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto("/history:734");
  await expect(page.locator('.chapter-stream article[id="734"]')).toBeInViewport();
  await page.getByText("Headings", {exact:true}).click();
  await page.getByRole("button", {name:"Print book"}).click();
  await page.getByRole("dialog", {name:"Print book"}).getByRole("button", {name:"Print current page"}).click();
  await page.emulateMedia({media:"print"});
  await expect(page.locator(".book-printout article > h3")).toHaveText(["history:734"]);
});

test("phone section menu keeps both destinations in view and supports Escape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const book of ["bukhari", "ibnhisham"]) {
    await page.goto("/" + book + "/1/1");
    const menu = page.getByRole("navigation", { name: "Book navigation" });
    const summary = menu.locator("summary");
    await summary.click();
    const destination = menu.locator('td[lang="ar"] a').nth(1);
    const bounds = await destination.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await destination.focus();
    await page.keyboard.press("Escape");
    await expect(summary).toBeFocused();
    await expect(destination).toBeHidden();
    await summary.click();
    await destination.click();
    await expect(page).toHaveURL(new RegExp("/" + book + "/1/2$"));
  }
});

test("the dock slider switches from site to passage text and back on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/bukhari");
  const dock = page.getByRole("navigation", { name: "Reading controls" });
  const site = dock.getByRole("button", { name: "Site text size" });
  const passage = dock.getByRole("button", { name: "Passage text size" });
  const slider = dock.getByRole("slider");
  const rootSize = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  await expect(page.getByRole("button", { name: "Book details" })).toHaveAttribute("aria-expanded", "false");
  const original = await rootSize();
  await site.click();
  await slider.press("ArrowLeft");
  await expect.poll(rootSize).toBeLessThan(original);
  const small = await rootSize();
  await slider.press("Escape");
  await page.getByRole("button", { name: "Show sections for chapter 1", exact: true }).click();
  await page.locator('tr[data-level="2"] a[href="/bukhari/1/1"]').first().click();
  await expect(passage).toContainText("100%");
  await passage.click();
  await expect(slider).toHaveValue("100");
  await slider.press("ArrowRight");
  await expect(passage).toContainText("105%");
  expect(await rootSize()).toBe(small);
  await slider.press("Escape");
  await page.goBack();
  await expect(site).toContainText("94%");
  await site.click();
  await expect(slider).toHaveValue("17");
  await dock.getByRole("button", { name: "Reset to 100%" }).click();
  await expect.poll(rootSize).toBe(original);
  await expect(site).toContainText("100%");
});

test("section text sizing persists independently of the toolbar and Share opens the book print range", async ({ page }) => {
  await page.goto("/bukhari/1/1");
  const dock = page.getByRole("navigation", { name: "Reading controls" });
  const trigger = dock.getByRole("button", { name: "Passage text size" });
  const slider = dock.getByRole("slider", { name: "Passage text size" });
  const reset = dock.getByRole("button", { name: "Reset to 100%" });
  const body = page.locator(".chapter-introduction section[lang=en] p").first();
  const font = (element: typeof body) => element.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  await trigger.click();
  await expect(reset).toBeDisabled();
  const normal = await font(body);
  const toolbar = await font(reset);
  await slider.press("ArrowRight");
  await expect(trigger).toContainText("105%");
  await expect.poll(() => font(body)).toBeGreaterThan(normal);
  expect(await font(reset)).toBe(toolbar);
  await page.reload();
  await expect(trigger).toContainText("105%");
  await trigger.click();
  await expect(reset).toBeEnabled();
  await expect.poll(() => font(body)).toBeGreaterThan(normal);
  await reset.click();
  await slider.press("Escape");
  await expect.poll(() => font(body)).toBe(normal);
  await page.locator(".hadith-record").first().locator(".reading-action-bar").getByLabel(/Share/i).click();
  await page.getByRole("dialog", { name: "Share", exact: true }).getByText("Print", { exact: true }).click();
  const print = page.getByRole("dialog", { name: "Print book" });
  await expect(print).toBeVisible();
  await expect(print.getByLabel("Range")).toHaveValue("sections");
});

test("desktop rail keeps the current section selected at its chapter opening", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const book of ["bukhari", "ibnhisham"]) {
    const path = "/" + book + "/1/1";
    await page.goto(path);
    await page.evaluate(() => window.scrollBy(0, 1));
    const rail = page.getByRole("navigation", { name: "Chapter headings" });
    await expect(rail.locator('[aria-current="location"]')).toHaveAttribute("href", path);
    await rail.locator('a[href="/' + book + '/1/2"]').first().click();
    await expect(rail.locator('[aria-current="location"]')).toHaveAttribute("href", "/" + book + "/1/2");
    await page.goBack();
    await expect(rail.locator('[aria-current="location"]')).toHaveAttribute("href", path);
  }
});

test("a signed-in reader can use the hydrated catalog before the offline copy finishes loading", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("islamdb-session", JSON.stringify({ uid: "reader", token: "fixture" })));
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { uid: "reader" } } }));

  const warm = Promise.withResolvers<void>();
  const catalog = /\/api\/v1\/catalog\/hadith(?:\?|$)/;
  let reads = 0;
  await page.route(catalog, async route => {
    reads++;
    await warm.promise;
    await route.continue();
  });
  const response = page.waitForResponse(catalog);
  try {
    await Promise.all([page.waitForResponse("**/api/v1/login/session"), page.goto("/books")]);
    await page.locator(".book-catalog-entry .book-catalog-info").first().click();
    await expect(page.locator(".book-catalog-dialog")).toBeVisible();
  } finally {
    warm.resolve();
    await response;
  }
  expect(reads).toBe(1);
});

for (const width of [390, 1280]) {
  test("Quran translation contents keep the selected book at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const base = "/quran/en-saheeh-intl";
    await page.goto("/en-saheeh-intl");
    await expect(page).toHaveURL(new RegExp(base + "$"));
    await expect(page.getByRole("heading", { name: "Translation: Saheeh International", exact: true })).toBeVisible();
    const juz = page.getByRole("tab", { name: width < 992 ? "Juz" : "Juz/Siparas", exact: true });
    await expect(juz).toHaveAttribute("aria-selected", "true");
    const details = page.locator('#toc-details-toggle[aria-expanded="false"]');
    await details.click();
    await expect(page.locator("#book-details")).toContainText("Assami-Bantley-Kennedy");
    await expect(page.getByRole("link", { name: "Start reading" })).toHaveAttribute("href", base + "/1/1");
    await page.locator('#toc-juz a[href="' + base + '/juz/2"]').first().click();
    await expect(page).toHaveURL(new RegExp(base + "/2/10$"));
    await expect(page.locator("main.quran-study-layout")).toBeVisible();
    await page.goBack();
    await expect(page.locator("#book-details")).toBeVisible();
    await page.getByRole("tab", { name: "Manzils" }).click();
    await page.locator('#toc-manzils a[href="' + base + '/manzil/2"]').first().click();
    await expect(page).toHaveURL(new RegExp(base + "/5/1$"));
    await page.locator('.chapter-breadcrumbs a[href="' + base + '"]').first().click();
    await page.getByRole("tab", { name: "Surahs" }).click();
    await page.getByRole("button", { name: "Show sections for Surah 2", exact: true }).click();
    await page.locator('#toc-surahs .toc-subsection-row a[href="' + base + '/2/1/1"]').first().click();
    await expect(page.locator("main.quran-study-layout")).toBeVisible();
    await page.locator('.chapter-breadcrumbs a[href="' + base + '/2"]').first().click();
    await expect(page).toHaveURL(new RegExp(base + "/2/1$"));
  });
}

test("a translation's authored introduction links back to the book and onward to study", async ({ page }) => {
  const base = "/quran/yusuf-ali";
  await page.goto(base + "?toc=surahs");
  await expect(page.locator("#toc-details-toggle")).toHaveAttribute("aria-expanded", "false");
  await page.locator('#toc-surahs a[href="' + base + '/introduction"]').first().click();
  const introduction = page.locator("main.book-introduction");
  await expect(introduction.locator("article h2").first()).toHaveText("1. Preface");
  await expect(introduction.getByLabel("Breadcrumb").getByRole("link")).toHaveAttribute("href", base);
  await introduction.locator("[data-reader-next]").click();
  await expect(page).toHaveURL(new RegExp(base + "/1/1$"));
  await expect(page.locator("main.quran-study-layout")).toBeVisible();
});

test("opening Headings and scrolling upward keep the current passage in place", async ({page}) => {
  await page.setViewportSize({width: 390, height: 850});
  await page.goto("/bukhari/2/3");
  await expect(page.locator("dialog.book-print-dialog")).toBeAttached();
  const section = page.locator('[data-section-url="/bukhari/2/3"]');
  const current = section.locator('[data-reading-level="2"] h3').first();
  await expect(current).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({top: 120, behavior: "instant"});
  });
  const position = () => current.evaluate(el => el.getBoundingClientRect().top);
  const before = await position();
  const summary = page.getByRole("navigation", {name: "Book navigation"}).locator("summary");
  await summary.click();
  expect(Math.abs(await position() - before)).toBeLessThan(1);
  await summary.click();
  expect(Math.abs(await position() - before)).toBeLessThan(1);
  await page.locator(".chapter-stream").dispatchEvent("wheel", {deltaY: -1});
  const previous = page.locator('[data-section-url="/bukhari/2/2"]');
  await page.waitForLoadState("networkidle");
  await expect(previous).toHaveCount(0);
  await expect.poll(async () => Math.abs(await position() - before)).toBeLessThan(1);
});

test("Hisn introduction has individual article pages and retains old anchors", async ({page}) => {
  await page.goto("/hisn");
  await page.getByRole("button", {name:"Show sections for Introduction"}).click();
  const links = page.locator('#toc td[lang=en] a[href^="/hisn/introduction/"]');
  await expect(links).toHaveCount(2);
  await links.first().click();
  await expect(page).toHaveURL("/hisn/introduction/1");
  await expect(page.locator("main article")).toHaveCount(1);
  await page.locator("[data-reader-next]").click();
  await expect(page).toHaveURL("/hisn/introduction/2");
  await expect(page.locator("#article-2 h2").first()).toHaveText(/The Virtue of Remembering Allah/);
  await expect(page.locator(".reading-dock [rel=prev]")).toHaveAttribute("href","/hisn/introduction/1");
  await page.goto("/hisn/introduction#article-2");
  await expect(page.locator("#article-2 h2").first()).toBeInViewport();
});

test("Introduction headings use the chapter rail on the full introduction and individual articles", async ({ page }) => {
  await page.setViewportSize({ width: 992, height: 844 });
  await page.goto("/hisn/introduction");
  const rail = page.locator('aside[aria-label="Introduction headings"]');
  const checkRail = async () => {
    await expect(rail).toBeVisible();
    await expect(rail).toHaveCSS("position", "sticky");
    expect(await rail.evaluate(el => el.clientWidth)).toBeGreaterThanOrEqual(240);
  };
  await checkRail();
  await rail.locator('a[href="/hisn/introduction/2"]').click();
  await expect(page).toHaveURL("/hisn/introduction/2");
  await expect(page.locator("article[data-article-url]")).toHaveCount(1);
  await checkRail();
  await page.setViewportSize({ width: 991, height: 844 });
  await expect(rail).toBeHidden();
  await expect(page.locator("#article-2")).toBeVisible();
});

for (const [alias, last] of [["hisn", 2], ["sharh/sharh-hisn", 11]] as const) {
  test(`${alias} introduction follows scrolling without adding history entries`, async ({page}) => {
    const base = "/" + alias + "/introduction";
    await page.goto(base);
    await page.locator("#article-" + last).waitFor();
    await page.evaluate(() => document.fonts.ready);
    const length = await page.evaluate(() => history.length);
    const overview = await page.title();
    for (const n of [last, 1, 0, 2]) {
      await page.evaluate(n => {
        const top = n ? document.getElementById("article-" + n)!.getBoundingClientRect().top + scrollY - 100 : 0;
        window.scrollTo({top,behavior:"instant"});
      }, n);
      await expect(page).toHaveURL(base + (n ? "/" + n : ""));
      await expect(page).toHaveTitle(n ? new RegExp(" — Introduction " + n + " [—|] ") : overview);
      await expect(page.locator("article[data-article-url]")).toHaveCount(last);
      expect(await page.evaluate(() => history.length)).toBe(length);
    }
    const scrolled = await page.title();
    await page.reload();
    await expect(page).toHaveTitle(scrolled);
    await expect(page.locator("article[data-article-url]")).toHaveCount(1);
    await expect(page.locator("#article-2")).toBeVisible();
  });
}

test("book breadcrumbs share one divider with the following heading", async ({ page }) => {
  await page.goto("/abudawud/introduction");
  const breadcrumbs = page.locator(".chapter-breadcrumbs").first();
  await expect(breadcrumbs).toHaveCSS("border-bottom-width", "0px");
  await expect(page.locator(".chapter-breadcrumbs + header").first()).toHaveCSS("border-top-width", "1px");

  await page.goto("/abudawud/2/101");
  await expect(breadcrumbs).toHaveCSS("border-bottom-width", "1px");
  await expect(page.locator('[data-reading-level="1"] > .passage-section-heading').first())
    .toHaveCSS("border-top-width", "0px");

  await page.locator("[data-section-url]").first().evaluate(section =>
    section.scrollIntoView({ block: "end", behavior: "instant" })
  );
  const next = page.locator('[data-section-url$="/2/102"]');
  await expect(next.locator(".chapter-breadcrumbs")).toHaveCSS("border-bottom-width", "0px");
  await expect(next.locator(".passage-section-heading").first()).toHaveCSS("border-top-width", "1px");
});

test("source and canonical breadcrumbs lead from the leaf back to the book", async ({ page }) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto("/abudawud/2/101");
  const source = ["/abudawud/2/101", "/abudawud/2", "/abudawud"];
  const canonical = ["straightening-rows", "lead", "worship", "prayer"]
    .map(id => "/abudawud/canonical/" + id);
  const report = page.locator("article").filter({hasText: "abudawud:672"}).first();
  const locations = report.locator("details:has(.hadith-canonical-location[lang=en])");
  await expect(locations.locator("summary")).toContainText("Straightening the rows ‹ Congregational prayer");
  await locations.locator("summary").click();
  for (const [selector, paths] of [
    [".hadith-source-location", source],
    [".hadith-canonical-location", [...canonical, "/abudawud?view=canonical"]],
  ] as const) {
    const links = locations.locator(selector + " a");
    await expect(links).toHaveCount(paths.length);
    for (const [i, href] of paths.entries()) await expect(links.nth(i)).toHaveAttribute("href", href);
  }
  for (const paths of [source, [...canonical, "/abudawud?view=canonical&topic=straightening-rows"]]) {
    if (paths !== source) await page.goto(paths[0]);
    for (const lang of ["en", "ar"]) {
      const trail = page.locator(".chapter-breadcrumbs").first().locator('[lang="' + lang + '"]');
      await expect(trail.locator("a")).toHaveCount(paths.length);
      await expect(trail).toContainText(" ‹ ");
      for (const [i, href] of paths.entries()) await expect(trail.locator("a").nth(i)).toHaveAttribute("href", href);
    }
  }
});

test("parallel and direct Mishkat references keep the same native subsection", async ({page}) => {
  const expected = ["/mishkat/1/4/1", "/mishkat/1/4", "/mishkat/1", "/mishkat"];
  for (const [path, scope] of [
    ["/bukhari:6675", '#also .hadith-parallel-reference:has(a[href="/mishkat/1/4#50"])'],
    ["/mishkat:50", "article.hadith-record"],
  ]) {
    await page.goto(path);
    const report = page.locator(scope).first();
    for (const lang of ["en", "ar"]) {
      const links = report.locator('[lang="' + lang + '"] .hadith-source-location a');
      await expect(links).toHaveCount(expected.length);
      expect(await links.evaluateAll(items => items.map(a => a.getAttribute("href")))).toEqual(expected);
      if (lang === "en") await expect(links.first()).toHaveText("Sihah Section");
    }
  }
});

test("Suyuti opens one contents level at a time", async ({ page }) => {
  await page.goto("/suyuti");
  const chapter = page.locator('#toc [data-chapter="2"] .toc-expand-btn');
  const section = page.locator("#toc tr").filter({ hasText: /S2\.1\s*Abu Bakr/ }).locator(".toc-expand-btn");
  const child = page.locator("#toc .book-outline-number").filter({ hasText: /^S2\.1\.2$/ });
  await chapter.click();
  await expect(section).toBeVisible();
  await expect(child).toHaveCount(0);
  await section.click();
  await expect(child).toBeVisible();
  await chapter.click();
  await chapter.click();
  await expect(section).toHaveAttribute("aria-expanded", "false");
  await expect(child).toHaveCount(0);
  await page.getByRole("button", { name: "Search chapters" }).click();
  await page.getByRole("searchbox", { name: "Search chapters" }).fill("S2.1.2");
  await expect(child).toBeVisible();
});
