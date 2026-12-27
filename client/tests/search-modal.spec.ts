import { test, expect } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1280]) {
  test(`search filter icon follows the active count at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:850});
    await page.goto("/bukhari:100");
    await page.getByRole("button", {name:"Search the library", exact:true}).click();
    const dialog = page.getByRole("dialog", {name:"Search the library"});
    const funnel = dialog.getByRole("button", {name:"Search filters"});
    await expect(funnel).toHaveCSS("opacity", "0.55");
    await dialog.getByRole("button", {name:"Search within Bukhari"}).click();
    await expect(funnel).toHaveCSS("opacity", "1");
    await dialog.getByRole("button", {name:"Remove Bukhari filter"}).click();
    await expect(funnel).toHaveCSS("opacity", "0.55");
  });

  test(
    "search scope, book filters and result restoration at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.goto("/bukhari:100");
      const trigger = page.getByRole("button", {
        name: "Search the library",
        exact: true,
      });
      await trigger.click();
      const dialog = page.getByRole("dialog", { name: "Search the library" });
      const scope = dialog.getByLabel("Search scope");
      const funnel = dialog.getByRole("button", { name: "Search filters" });
      await expect(scope).toHaveValue("all");
      await expect(funnel).toHaveAttribute("aria-expanded", "false");
      await dialog
        .getByRole("button", { name: "Search within Bukhari" })
        .click();
      await expect(scope).toHaveValue("custom");
      await funnel.click();
      await expect(
        dialog.getByRole("checkbox", { name: "Bukhari", exact: true }),
      ).toBeChecked();
      await dialog
        .getByRole("searchbox", { name: "Filter books and sources" })
        .fill("sahihayn");
      await dialog
        .getByRole("checkbox", { name: "Sahihayn", exact: true })
        .check();
      await funnel.click();
      await dialog
        .getByRole("button", { name: "Remove Bukhari filter" })
        .click();
      const input = dialog.getByRole("searchbox", {
        name: "Search the library",
      });
      await input.fill("mercy");
      const highlights = dialog.locator(".command-search-fragment mark");
      await expect(highlights.first()).toBeVisible();
      expect((await highlights.allTextContents()).every(word => word.toLowerCase().includes("mercy"))).toBeTruthy();
      await input.press("Enter");
      await expect(page).toHaveURL(/\?q=mercy&b=sahihayn$/);
      await expect(page.locator("article a").first()).toBeVisible();
      await page.getByRole("button", { name: "Edit search" }).click();
      await expect(
        dialog.getByRole("button", { name: "Remove Sahihayn filter" }),
      ).toBeVisible();
      await dialog.getByRole("button", { name: "Clear all" }).click();
      await scope.selectOption("quran");
      await input.fill("الرحمن");
      await expect(input).toHaveAttribute("dir", "rtl");
      const first = dialog.locator(".command-search-match").first();
      await expect(first).toBeVisible({ timeout: 15000 });
      const href = await first.getAttribute("href");
      // A surah shortcut redirects to its first study section.
      const destination = await page.request.head(new URL(href!, page.url()).href);
      expect(destination.ok()).toBeTruthy();
      await input.press("ArrowDown");
      await input.press("Enter");
      await expect(page).toHaveURL(destination.url());
      await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting", "");
      await page.keyboard.press("Control+k");
      await expect(dialog).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    },
  );
}

test("Quran home searches Quran by default for suggestions and Enter", async ({ page }) => {
  await page.goto("/quran");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting", "");
  await page.getByRole("button", { name: "Search the library", exact: true }).click();
  const dialog = page.locator(".command-search-dialog");
  const input = dialog.getByRole("searchbox", { name: "Search the library" });
  await expect(dialog.getByLabel("Search scope")).toHaveValue("quran");
  await expect(dialog.getByText("Search within Quran")).toHaveCount(0);
  await input.fill("mercy");
  await expect(dialog.locator('.command-search-match[href^="/quran"]').first()).toBeVisible();
  await input.press("Enter");
  await expect(page).toHaveURL(url => url.pathname === "/" && url.searchParams.get("q") === "mercy");
  expect(new URL(page.url()).searchParams.getAll("b")).toEqual(["quran", "tafsir", "translations"]);
  await expect(page.locator('.search-result a[href^="/quran"]').first()).toBeVisible();
  await page.getByText("Clear all", { exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get("q") === "mercy" && !url.searchParams.has("b"));
});

test("bilingual ayah suggestions use each language's font and direction", async ({ page }) => {
  await page.goto("/quran");
  await page.getByRole("button", { name: "Search the library", exact: true }).click();
  const dialog = page.locator(".command-search-dialog");
  await dialog.locator(".command-search-input").fill("لا تدري لعل الله");
  const match = dialog.locator('.command-search-match[href="/quran:65:1"]');
  const arabic = match.locator('.command-search-fragment[lang="ar"]').first();
  const english = match.locator('.command-search-fragment[lang="en"]').first();
  await expect(arabic.locator("mark").first()).toBeVisible();
  await expect(arabic).toHaveCSS("direction", "rtl");
  await expect(english).toHaveCSS("direction", "ltr");
  await expect(english).toHaveCSS("font-family", /^["']?Inter Display/);
  await expect(english).toContainText("In the name of Allah");
});

test("Quran study and Mushaf open search in their reading context", async ({page}) => {
  await page.goto("/quran/1/1");
  await page.getByRole("button",{name:"Search the library",exact:true}).click();
  const dialog = page.locator(".command-search-dialog");
  await expect(dialog.getByRole("button",{name:"Search within Saheeh Int'l"})).toBeVisible();
  await expect(dialog.getByLabel("Search scope")).toHaveValue("quran");
  await page.keyboard.press("Escape");
  await page.goto("/quran/page/2");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting", "");
  await page.getByRole("button",{name:"Search Quran",exact:true}).first().click();
  await expect(dialog.getByLabel("Search scope")).toHaveValue("quran");
  await page.keyboard.press("Escape");
  await page.locator('[data-mushaf-page="2"] .quran-mushaf-opener').click();
  await expect(page.getByRole("button",{name:"Next spread"})).toBeVisible();
  await page.keyboard.press("Control+k");
  const input = dialog.getByRole("searchbox",{name:"Search Quran",exact:true});
  await expect(input).toBeFocused();
  await expect(dialog.getByLabel("Search filters")).toBeHidden();
  await input.fill("mercy");
  const link = dialog.locator(".command-search-match").first();
  await expect(link).toBeVisible({timeout:15000});
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.locator(".quran-mushaf-book[open]")).toBeVisible();
});

test("Escape dismisses suggestions before the dialog and returns focus", async ({ page }) => {
  await page.goto("/bukhari:100");
  const trigger = page.getByRole("button", { name: "Search the library", exact: true });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Search the library" });
  const input = dialog.getByRole("searchbox", { name: "Search the library" });
  await input.fill("mercy");
  const first = dialog.locator(".command-search-match").first();
  await expect(first).toBeVisible();
  await input.press("Escape");
  await expect(first).toBeHidden();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("mercy");
  await input.fill("mercy ");
  await expect(first).toBeVisible();
  await input.press("Escape");
  await input.press("Escape");
  await expect(trigger).toBeFocused();
});

test("Edit search restores the submitted query after a draft is dismissed", async ({ page }) => {
  await page.goto("/?q=mercy&b=bukhari");
  const edit = page.getByRole("button", { name: "Edit search" });
  await edit.click();
  const dialog = page.getByRole("dialog", { name: "Search the library" });
  const input = dialog.getByRole("searchbox", { name: "Search the library" });
  await input.fill("draft");
  await dialog.getByRole("button", { name: "Remove Bukhari filter" }).click();
  await dialog.getByRole("button", { name: "Close search" }).click();
  await page.keyboard.press("Control+k");
  await expect(input).toHaveValue("draft");
  await expect(dialog.getByLabel("Search scope")).toHaveValue("all");
  await dialog.getByRole("button", { name: "Close search" }).click();
  await edit.click();
  await expect(input).toHaveValue("mercy");
  await expect(dialog.getByRole("button", { name: "Remove Bukhari filter" })).toBeVisible();
});

test("Quran suggestions keep the current Mushaf or Tafsir destination", async ({ page }) => {
  for (const [path, destination] of [
    ["/quran/page/2", /^\/quran\/page\/\d+\?ayah=\d+:\d+/],
    ["/quran/tafsir/mokhtasar/quran:2:143", /^\/quran\/tafsir\/mokhtasar\/quran:\d+:\d+/],
  ] as const) {
    await page.goto(path);
    await page.getByRole("button", { name: "Search the library", exact: true }).click();
    const dialog = page.locator(".command-search-dialog");
    await expect(dialog.getByLabel("Search scope")).toHaveValue("quran");
    await dialog.locator(".command-search-input").fill("الرحمن");
    // Dictionary and catalog suggestions can precede the first ayah.
    const selector = path.startsWith("/quran/page/")
      ? '[href^="/quran/page/"][href*="?ayah="]'
      : '[href^="/quran/tafsir/mokhtasar/quran:"]';
    const match = dialog.locator(".command-search-match" + selector).first();
    await expect(match).toHaveAttribute("href", destination, { timeout: 20000 });
    await expect(match.locator('small span[lang="ar"]')).toHaveAttribute("dir", "rtl");
    await expect(match.locator('small span[lang="en"]')).toHaveAttribute("dir", "ltr");
    const href = await match.getAttribute("href");
    await match.click();
    await expect(page).toHaveURL(new URL(href!, page.url()).href);
  }
});

test("the displayed work supplies the search shortcut before filters load", async ({ page }) => {
  await page.route("**/api/v1/search/filters", route => route.fulfill({ json: [] }));
  for (const [path, name, field, alias] of [
    ["/bukhari/1/1", "Bukhari", "b", "bukhari"],
    ["/quran/en-pickthall/2/1", "Pickthall", "tafsir", "en-pickthall"],
    ["/quran/tafsir/mokhtasar/quran:2:143", "Mokhtasar", "tafsir", "mokhtasar"],
    ["/sharh/mukhtalif-ibnqutaybah/bukhari:182", "Taʾwīl Mukhtalif al-Ḥadīth", "b", "mukhtalif-ibnqutaybah"],
  ]) {
    await page.goto(path);
    await expect(page.locator('[data-search-book="' + alias + '"]')).toBeVisible();
    await page.getByRole("button", { name: "Search the library", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Search the library" });
    await expect(dialog.getByLabel("Search scope")).toHaveValue(path.startsWith("/quran") ? "quran" : "all");
    await dialog.getByRole("button", { name: "Search within " + name, exact: true }).click();
    const query = dialog.getByRole("searchbox", { name: "Search within " + name });
    await query.fill("mercy");
    await query.press("Enter");
    await expect.poll(() => new URL(page.url()).searchParams.get(field)).toBe(alias);
  }
});

test("opening Mushaf toolbar search carries the header draft into Quran scope", async ({ page }) => {
  await page.goto("/quran/page/2");
  await page.getByRole("button", { name: "Search the library", exact: true }).click();
  const dialog = page.locator(".command-search-dialog");
  await dialog.locator(".command-search-input").fill("patience");
  await dialog.getByRole("button", { name: "Close search" }).click();
  await page.getByRole("button", { name: "Search Quran", exact: true }).first().click();
  await expect(dialog.getByLabel("Search scope")).toHaveValue("quran");
  await expect(dialog.locator(".command-search-input")).toHaveValue("patience");
});

test("editing a filtered results URL preserves each filter in navigation and the API request", async ({ page }) => {
  const filters = "b=bukhari&b=muslim&book=bukhari&corpus=hadith&category=chapter";
  await page.goto("/?q=mercy&" + filters);
  await page.getByRole("button", { name: "Edit search" }).click();
  const dialog = page.getByRole("dialog", { name: "Search the library" });
  const input = dialog.locator('input[name="q"]');
  await input.fill("prayer");
  const requested = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === "/api/v1/search" && url.searchParams.get("q") === "prayer";
  });
  await input.press("Enter");
  const api = new URL((await requested).url());
  for (const url of [api, new URL(page.url())]) {
    expect(url.searchParams.getAll("b")).toEqual(["bukhari", "muslim"]);
    for (const [field, value] of new URLSearchParams(filters))
      expect(url.searchParams.getAll(field)).toContain(value);
  }
});

test("Tafsir suggestions and submitted searches carry both selected works", async ({ page }) => {
  await page.goto("/quran/tafsir/mokhtasar/quran:2:143");
  await page.getByRole("button", { name: "Search the library", exact: true }).click();
  const dialog = page.locator(".command-search-dialog");
  await dialog.getByRole("button", { name: "Search within Mokhtasar" }).click();
  const filters = dialog.getByRole("button", { name: "Search filters" });
  await filters.click();
  const books = dialog.getByRole("searchbox", { name: "Filter books and sources" });
  await books.fill("tabari");
  await dialog.getByRole("checkbox", { name: "Tabari", exact: true }).check();
  await filters.click();
  const suggestion = page.waitForRequest(r => new URL(r.url()).pathname.endsWith("/search/suggestions"));
  await dialog.locator('input[name="q"]').fill("patience");
  const query = new URL((await suggestion).url()).searchParams;
  expect(query.getAll("tafsir").sort()).toEqual(["mokhtasar", "tabari"]);
  expect(query.getAll("b")).toEqual(["tafsir"]);
  await dialog.locator('input[name="q"]').press("Enter");
  await expect(page).toHaveURL(/\/quran\?.*q=patience/);
  const results = new URL(page.url()).searchParams;
  expect(results.get("mode")).toBe("tafsir");
  expect(results.get("tafsirMode")).toBe("mokhtasar");
  expect(results.getAll("tafsir").sort()).toEqual(["mokhtasar", "tabari"]);
});

test("scoped searches return records from the selected works across result pages", async ({ request }) => {
  const cases: [string, RegExp][] = [
    ["b=bukhari", /^\/bukhari[:/]/],
    ["b=bukhari&b=muslim", /^\/(bukhari|muslim)[:/]/],
    ["b=sahihayn", /^\/(bukhari|muslim|lulu-marjan)[:/]/],
    ["b=sharh", /^\/sharh\//],
    ["b=sirah", /^\/(ibnhisham|history|yqsirah)[:/]/],
    ["b=blog", /^\/blog\//],
    ["b=community", /^\/community\//],
    ["b=quran", /^\/quran:\d+:\d+$/],
    ["b=tafsir", /^\/quran\/tafsir\//],
    ["b=translations", /^\/quran\/[^/]+\/quran:/],
    ["tafsir=mokhtasar&tafsir=tabari", /^\/quran\/tafsir\/(mokhtasar|tabari)\//],
    ["tafsir=en-pickthall", /^\/quran\/en-pickthall\//],
    ["b=bukhari&tafsir=mokhtasar", /^(\/bukhari[:/]|\/quran\/tafsir\/mokhtasar\/)/],
  ];
  for (const [filter, expected] of cases) {
    const path = "/api/v1/search?q=mercy&limit=8&" + filter;
    const first = await request.get(path);
    expect(first.ok(), filter).toBeTruthy();
    const { items, nextOffset } = await first.json();
    expect(items.length, filter).toBeGreaterThan(0);
    const ids = new Set<string>();
    const check = (rows: { id: string; url: string }[]) => {
      for (const row of rows) {
        expect(row.url, filter).toMatch(expected);
        expect(ids.has(row.id), filter + " repeated " + row.id).toBeFalsy();
        ids.add(row.id);
      }
    };
    check(items);
    if (nextOffset != null) check((await (await request.get(path + "&offset=" + nextOffset)).json()).items);
  }
});

test("autocomplete respects intersections, exact references and Quran text scope", async ({ request }) => {
  const suggestions = async (params: string) => {
    const response = await request.get("/api/v1/search/suggestions?" + params);
    expect(response.ok(), params).toBeTruthy();
    return (await response.json()).items as { url: string; type: string }[];
  };
  const byBook = await suggestions("q=mercy&book=bukhari");
  expect(byBook.length).toBeGreaterThan(0);
  expect(byBook.every(row => /^\/bukhari[:/]/.test(row.url))).toBeTruthy();
  expect(await suggestions("q=mercy&book=bukhari&corpus=translation")).toEqual([]);
  expect(await suggestions("q=mercy&category=nonexistent")).toEqual([]);
  const mixed = await suggestions("q=bukhari:100&b=bukhari&tafsir=mokhtasar");
  expect(mixed.map(row => row.url)).toContain("/bukhari:100");
  const text = await suggestions("q=الرحمن&b=quran&area=quran");
  expect(text.length).toBeGreaterThan(0);
  expect(text.every(row => ["Ayah", "Surah", "intro"].includes(row.type))).toBeTruthy();
  expect((await suggestions("q=Pickthall&b=quran&area=quran")).map(row => row.type)).not.toContain("Translation");
});

test("selecting a translation suggestion opens the matching edition", async ({ page }) => {
  await page.goto("/quran/en-pickthall/2/1");
  await page.getByRole("button", { name: "Search the library", exact: true }).click();
  const dialog = page.locator(".command-search-dialog");
  await dialog.getByRole("button", { name: "Search within Pickthall" }).click();
  await dialog.locator('input[name="q"]').fill("mercy");
  const first = dialog.locator(".command-search-match").first();
  await expect(first).toHaveAttribute("href", /^\/quran\/en-pickthall\/quran:/);
  await first.click();
  await expect(page.locator('main[data-reader-quran-book="en-pickthall"]')).toBeVisible();
});

test("a general source keeps the selected Tafsir group's membership on reload", async ({ request }) => {
  const endpoint = "/api/v1/pages/quran?q=mercy&tafsir=tafsir-english";
  const selected = await (await request.get(endpoint)).json();
  const combined = await (await request.get(endpoint + "&b=tafsir")).json();
  expect(selected.items.length).toBeGreaterThan(0);
  expect(combined.facets.book).toEqual(selected.facets.book);
  expect(combined.items.map((row: {id: string}) => row.id)).toEqual(selected.items.map((row: {id: string}) => row.id));
  const edition = await (await request.get("/api/v1/pages/quran?q=mercy&book=en-pickthall")).json();
  expect(edition.items.length).toBeGreaterThan(0);
  expect(Object.keys(edition.facets.book)).toEqual(["en-pickthall"]);
});

test("catalog suggestions stay selected as unique indexed destinations arrive", async ({ page }) => {
  await page.route("**/reader/quran/dictionary?**", route => route.fulfill({ json: { items: [], total: 0 } }));
  const catalog = Array.from({ length: 10 }, (_, i) => ({
    type: "Book", url: "/book-" + i, label: "Book " + i,
  }));
  let releaseIndex!: () => void;
  const indexGate = new Promise<void>(resolve => { releaseIndex = resolve; });
  let releaseOld!: () => void;
  const oldGate = new Promise<void>(resolve => { releaseOld = resolve; });
  await page.route("**/search/suggestions?**", async route => {
    const params = new URL(route.request().url()).searchParams;
    const q = params.get("q");
    const indexed = params.get("part") === "index";
    if (indexed && q === "books") await indexGate;
    if (indexed && q === "older") await oldGate;
    const items = q === "books" ? indexed ? [catalog[0], {type:"hadith", url:"/bukhari:1", label:"Passage"}] : catalog
      : [{type:"Book", url:"/" + q, label:q}];
    await route.fulfill({json:{items}});
  });
  await page.goto("/quran");
  await page.getByRole("button", { name: "Search the library", exact: true }).click();
  const dialog = page.locator(".command-search-dialog");
  const input = dialog.locator(".command-search-input");
  const rows = dialog.locator(".command-search-match");
  await input.fill("books");
  await expect(rows).toHaveCount(10);
  await input.press("ArrowDown");
  releaseIndex();
  await expect(rows).toHaveCount(11);
  await expect(rows.last()).toHaveAttribute("href", "/bukhari:1");
  await expect(dialog.locator(".command-search-match.current")).toHaveAttribute("href", "/book-0");
  const oldRequest = page.waitForRequest(r => r.url().includes("q=older") && r.url().includes("part=index"));
  await input.fill("older");
  await oldRequest;
  await input.fill("newer");
  await expect(rows.first()).toHaveAttribute("href", "/newer");
  const oldFinished = page.waitForEvent("requestfinished", r => r.url().includes("q=older") && r.url().includes("part=index"));
  releaseOld();
  await oldFinished;
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("href", "/newer");
});

test("Quran home legacy links allow all library filters", async ({page}) => {
  await page.setViewportSize({width:1280, height:850});
  await page.goto("/quran?q=mercy");
  const filters = page.locator("#search-results-filters");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting", "");
  for (const name of ["Quran", "Translation"])
    await expect(filters.getByRole("checkbox", {name, exact:true})).toBeChecked();
  await expect(filters.getByRole("checkbox", {name:"Hadith", exact:true})).toBeEnabled();
  await page.getByText("Clear all", {exact:true}).click();
  await expect(page).toHaveURL(/\/\?q=mercy$/);
});

test("one primary source shows only its groups and preserves selected children", async ({ page }, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Search the library", exact: true }).click();
  const dialog = page.locator(".command-search-dialog");
  await dialog.getByRole("button", { name: "Search filters" }).click();
  const groups = dialog.locator(".command-search-filter-group[open] summary > span:first-child");
  const visibleGroups = dialog.locator(".command-search-filter-group:visible summary > span:first-child");
  const sources = dialog.locator(".command-search-source-options input:visible");
  const source = (value: string) => dialog.locator('.command-search-source-options input[value="' + value + '"]');
  await expect(visibleGroups).toHaveCount(8);
  for (const [value, titles] of Object.entries({
    hadith: ["Hadith Book Groups", "Hadith Books"],
    sharh: ["Sharh Books"],
    tafsir: ["Ayah Study", "Tafsir Book Groups", "Tafsir Books"],
    translations: ["Translations"],
    sirah: ["History Books"],
    quran: [],
    blog: [],
    community: [],
  })) {
    await source(value).check();
    await expect(sources).toHaveCount(8);
    await expect(visibleGroups).toHaveText(titles);
    await expect(groups).toHaveText(titles);
    if (value === "hadith") await dialog.screenshot({ path: info.outputPath("hadith.png") });
    if (titles.length) {
      await groups.first().click();
      await expect(groups).toHaveText(titles.slice(1));
    }
    await source(value).uncheck();
    await expect(visibleGroups).toHaveCount(8);
    await expect(groups).toHaveCount(0);
  }
  await source("hadith").check();
  await dialog.getByRole("checkbox", { name: "Bukhari", exact: true }).check();
  await expect(visibleGroups).toHaveText(["Hadith Book Groups", "Hadith Books"]);
  await source("sirah").check();
  await expect(visibleGroups).toHaveCount(8);
  await source("hadith").uncheck();
  await expect(visibleGroups).toHaveText(["History Books"]);
  await source("sirah").uncheck();
  await expect(dialog.getByRole("checkbox", { name: "Bukhari", exact: true })).toBeChecked();
  await expect(groups).toHaveText(["Hadith Books"]);
});
