import { test, expect } from "@playwright/test";

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() =>
    sessionStorage.setItem("sunnah-seen", "1"),
  );
});
for (const width of [390, 1440]) {
  test(
    "catalog filtering, details and collection navigation at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/books?history");
      await expect(
        page.getByRole("heading", { name: "History books" }),
      ).toBeVisible();
      await page
        .getByRole("searchbox", { name: "Search books in this collection" })
        .fill("hisham");
      const details = page.getByRole("button", { name: /Book details/ });
      await expect(details).toHaveCount(1);
      await details.click();
      await expect(
        page.getByRole("dialog").getByRole("link", { name: "Open book" }),
      ).toHaveAttribute("href", "/ibnhisham");
      await page.keyboard.press("Escape");
      if (width === 390)
        await page
          .getByRole("combobox", { name: "Book collection" })
          .selectOption("mushaf");
      else
        await page
          .getByRole("navigation", { name: "Book collections" })
          .getByRole("link", { name: "Mushaf" })
          .click();
      await expect(
        page.getByRole("heading", { name: "Quran mushafs" }),
      ).toBeVisible();
      await expect(
        page.locator('.catalog-rows a[href="/quran/page/1?script=warsh"]'),
      ).toBeVisible();
      await expect(page.locator(".site-mode-switcher")).toHaveCount(0);
      await page.locator('.catalog-rows a[href="/quran/page/1?script=warsh"]').click();
      await expect(page.getByRole("button", { name: "Navigate Quran" })).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("heading", { name: "Quran mushafs" })).toBeVisible();
      await expect(page.locator(".site-mode-switcher")).toHaveCount(0);
    },
  );
}
test("Practice reveals and hides words without leaving the printed page", async ({
  page,
}) => {
  await page.goto("/quran/page/42?memorize");
  const sheet = page.locator('[data-mushaf-page="42"]');
  const hidden = sheet.locator(".quran-practice-word.concealed");
  const count = await hidden.count();
  expect(count).toBeGreaterThan(10);
  await hidden.first().click();
  await expect(hidden).toHaveCount(count - 1);
  await sheet.locator("header").getByRole("button", { name: "View all words" }).click();
  await expect(hidden).toHaveCount(0);
  await sheet.locator("footer").getByRole("button", { name: "Hide one ayah" }).click();
  await expect(hidden.first()).toBeVisible();
  await expect(page).toHaveURL(/page\/42\?memorize$/);
});
test("guest email settings return to the Quran settings disclosure", async ({
  page,
}) => {
  await page.goto("/community/email-preferences?from=/quran/settings");
  await page.getByRole("link", { name: "Back to My Settings" }).click();
  await expect(page.locator("#settings-email-section")).toHaveAttribute(
    "open",
    "",
  );
  await expect(
    page.getByRole("link", { name: "Email preferences" }),
  ).toBeVisible();
});
test("Mushaf opens the facing pages around page 42 and advances by a spread", async ({
  page,
}) => {
  await page.goto("/quran/page/42");
  await page.getByRole("button", { name: "Open full-screen book" }).click();
  const spread = page.locator(".mushaf-spread");
  await expect(spread.locator(".quran-mushaf-leaf .quran-mushaf-page-number")).toHaveText([
    "41",
    "42",
  ]);
  await spread.getByRole("button", { name: "Next spread" }).click();
  await expect(spread.locator(".quran-mushaf-leaf .quran-mushaf-page-number")).toHaveText([
    "43",
    "44",
  ]);
  await spread
    .getByRole("button", { name: "Close full-screen Mushaf" })
    .click();
  await expect(spread).toBeHidden();
  await expect(page).toHaveURL(/\/quran\/page\/43$/);
});
test("MCP overview opens connection instructions and serves the tool schema", async ({
  page,
  request,
}) => {
  await page.goto("/mcp-server");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Ask Islamic questions",
  );
  await page.locator('[aria-controls="mcp-platform-codex"]').click();
  await expect(page.locator("#mcp-code-codex")).toContainText(
    new URL("/mcp", page.url()).href,
  );
  const schema = await request.get("/mcp-server/schema.json");
  expect(schema.ok()).toBeTruthy();
  const catalog = await schema.json();
  const rpc = (method: string, params: object, headers: Record<string, string> = {}) =>
    request.post("/mcp", { headers, data: { jsonrpc: "2.0", id: 1, method, params } });
  const handshake = await rpc("initialize", { protocolVersion: catalog.protocolVersion });
  expect((await handshake.json()).result.serverInfo).toEqual(catalog.serverInfo);
  const headers = { "MCP-Protocol-Version": catalog.protocolVersion };
  const discovery = await rpc("tools/list", {}, headers);
  expect((await discovery.json()).result.tools).toEqual(catalog.tools);
  const lookup = await rpc("tools/call", { name: "lookup_book", arguments: { alias: "bukhari" } }, headers);
  expect((await lookup.json()).result.structuredContent.book.alias).toBe("bukhari");
  const pageTool = await rpc("tools/call", { name: "lookup_quran_page", arguments: { page: 2 } }, headers);
  expect((await pageTool.json()).result.structuredContent.ayahs[0].reference).toBe("quran:2:1");
  const searchTool = await rpc("tools/call", { name: "search_hadith", arguments: { query: "prayer", books: ["bukhari"], limit: 1 } }, headers);
  expect((await searchTool.json()).result.structuredContent.results[0].reference).toMatch(/^bukhari:/);
  expect((await rpc("ping", {})).status()).toBe(400);
  expect((await rpc("ping", {}, { ...headers, Origin: "https://example.invalid" })).status()).toBe(403);
  const preflight = await request.fetch("/mcp", { method: "OPTIONS", headers: { Origin: "https://claude.ai" } });
  expect(preflight.status()).toBe(204);
  expect(preflight.headers()["access-control-allow-headers"]).toContain("MCP-Protocol-Version");
});
test("canonical tafsir links and Quran divisions open their source passage", async ({
  request,
}) => {
  for (const [entry, destination] of [
    ["/quran/tafsir/mokhtasar/2/255", "/quran/tafsir/mokhtasar/quran:2:255"],
    ["/quran/juz/1", "/quran/1/1"],
    ["/quran/tafsir/mokhtasar/manzil/1", "/quran/tafsir/mokhtasar/quran:1:0"],
  ]) {
    const response = await request.get(entry);
    expect(response.ok()).toBeTruthy();
    expect(new URL(response.url()).pathname).toBe(destination);
  }
});

for (const width of [390, 1440]) {
  test("Quran TOC division links, search and passage expansion at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/quran");
    await expect(page.getByRole("link", { name: "Start reading" })).toHaveAttribute("href", "/quran/1/1");
    await expect(page.locator("#toc-juz tr.chapter")).toHaveCount(30);
    await expect(page.locator("#toc-juz tr").nth(1).getByRole("link", { name: "al-Baqarah" })).toHaveAttribute("href", "/quran/2/10");
    await page.getByRole("tab", { name: "Juz/Siparas" }).press("ArrowRight");
    await expect(page.locator("#toc-surahs tr.chapter")).toHaveCount(114);
    const search = page.getByRole("searchbox", { name: "Search surahs" });
    await search.fill("fatihah");
    await expect(page.locator("#toc-surahs tr.chapter")).toHaveCount(1);
    await search.fill("");
    await page.getByRole("button", { name: "Show sections for Surah 1", exact: true }).click();
    await expect(page.getByRole("link", { name: "Prayer for guidance on the straight path" })).toHaveAttribute("href", "/quran/1/1/2");
    await page.getByRole("tab", { name: "Manzils" }).click();
    await expect(page.locator("#toc-manzils tr.chapter")).toHaveCount(7);
  });
}

test("Quran Navigate filters Arabic digits, changes surah, and opens the selected ayah", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/quran");
  await page.getByRole("button", { name: "Navigate Quran" }).click();
  const rail = page.getByRole("dialog", { name: "Navigate Quran" });
  await rail.getByRole("tab", { name: "Surah", exact: true }).press("ArrowRight");
  await rail.getByRole("searchbox", { name: "Search Surah" }).fill("baqarah");
  await rail.getByRole("button", { name: /Select al-Baqarah ayahs/ }).click();
  const ayah = rail.getByRole("searchbox", { name: "Search Ayah" });
  await ayah.fill("٢٥٥");
  await expect(rail.getByRole("link", { name: "255", exact: true })).toBeVisible();
  await ayah.press("Enter");
  await expect(page).toHaveURL(/\/quran:2:255$/);
  await page.getByRole("button", { name: "Navigate Quran" }).click();
  await rail.getByRole("tab", { name: "Page", exact: true }).click();
  await expect(rail.locator(".quran-page-group-title")).toHaveCount(30);
  await expect(rail.getByRole("link", { name: "Page 42", exact: true })).toHaveAttribute("aria-current", "location");
});

test("Mushaf drawer shortcuts preserve practice mode, edition and selected reference", async ({ page }) => {
  await page.goto("/quran/page/42?memorize&script=indo-pak");
  await page.getByRole("button", { name: "Choose a Juz. Current Juz 3." }).click();
  const rail = page.getByRole("dialog", { name: "Navigate Quran" });
  await expect(rail.getByRole("tab", { name: "Juz" })).toHaveAttribute("aria-selected", "true");
  await expect(rail.locator('a[aria-current="location"]')).toContainText("Juz 3");
  await rail.getByRole("button", { name: "Close Quran navigation" }).click();
  await page.getByRole("button", { name: "Choose a Mushaf page. Current page 42." }).click();
  await expect(rail.getByRole("tab", { name: "Page" })).toHaveAttribute("aria-selected", "true");
  await rail.getByRole("link", { name: "Page 43", exact: true }).click();
  await expect(page).toHaveURL(/\/quran\/page\/43\?/);
  const query = new URL(page.url()).searchParams;
  expect(query.get("ayah")).toMatch(/^2:/);
  expect(query.has("memorize")).toBe(true);
  expect(query.get("script")).toBe("indo-pak");
});

test("Quranic studies library retains its layout and link styling after browser Back", async ({ page }) => {
  await page.goto("/quran");
  const contents = page.locator("main", { has: page.locator("#toc-juz") });
  const row = contents.locator("#toc-juz tr.chapter").nth(23);
  const juz = row.getByRole("link", { name: "Juz 24", exact: true });
  await expect(juz).toHaveCSS("text-decoration-line", "none");
  const width = await contents.evaluate(el => el.getBoundingClientRect().width);

  await row.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(0);
  await row.getByRole("link", { name: "al-Zumar" }).click();
  await expect(contents).toHaveCount(0);
  await page.goBack();
  await page.mouse.move(0, 0);
  await expect(page).toHaveURL(/\/quran$/);
  await expect(contents).toHaveClass(/\bux-book-toc\b/);
  await expect(juz).toHaveCSS("text-decoration-line", "none");
  expect(await contents.evaluate(el => el.getBoundingClientRect().width)).toBe(width);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
});

test("Quranic studies library restores the shelf, filtered outline and scroll position through history", async ({ page }) => {
  await page.goto("/quran");
  await page.getByRole("button", { name: "English Tafsirs", exact: true }).click();
  await page.getByRole("button", { name: "Next book" }).click();
  await page.getByRole("tab", { name: "Surahs", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search surahs" });
  await search.fill("baqarah");
  const expand = page.locator("#toc-surahs .toc-expand-btn").first();
  await expect(expand).toHaveAttribute("aria-expanded", "true");
  await expand.click();
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  const target = page.locator("#toc-surahs tr.chapter a").first();
  await target.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const y = await page.evaluate(() => scrollY);
  await target.click();
  await expect(target).toHaveCount(0);
  for (let visit = 0; visit < 2; visit++) {
    if (visit) {
      await page.goForward();
      await expect(target).toHaveCount(0);
    }
    await page.goBack();
    await expect(search).toHaveValue("baqarah");
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".library-shelf")).toBeHidden();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
  }
  await search.fill("");
  await expect(page.locator(".library-deck-controls")).toHaveText(/2 \/ 14/);
});

for (const opener of ["Open menu", "Navigate Quran", "Search the library"]) {
  test("browser Back dismisses " + opener + " and releases page scrolling", async ({ page }) => {
    await page.goto("/bookmarks");
    await page.locator('.site-primary-nav a[href="/quran"]').click();
    await expect(page.locator("#toc-juz tr.chapter")).toHaveCount(30);
    await page.getByRole("button", { name: opener, exact: true }).click();
    await expect(page.locator("dialog[open],.offcanvas.show")).toHaveCount(1);
    await page.goBack();
    await expect(page).toHaveURL(/\/bookmarks$/);
    await expect(page.locator("dialog[open],.offcanvas.show,.offcanvas-backdrop")).toHaveCount(0);
    await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
  });
}

test("desktop contents rail follows the visible heading without moving the page", async ({ page }) => {
  await page.goto("/quran");
  await page.getByRole("tab", { name: "Surahs", exact: true }).click();
  const row = page.locator('#toc-surahs [data-chapter="94"]');
  await row.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
  const nav = page.getByRole("navigation", { name: "Book contents" });
  await expect.poll(() => nav.evaluate(el => {
    const active = el.querySelector('[aria-current="location"]');
    if (!active || !el.scrollTop) return false;
    const link = active.getBoundingClientRect();
    const rail = el.getBoundingClientRect();
    return link.top >= rail.top - 1 && link.bottom <= rail.bottom + 1;
  })).toBe(true);
});

test("reader mode can reopen the same destination after Back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/quran");
  const mode = page.getByRole("combobox", { name: "Reader mode" });
  for (let visit = 0; visit < 2; visit++) {
    await mode.selectOption("/quran/page/1");
    await expect(page).toHaveURL(/\/quran\/page\/1$/);
    await page.goBack();
    await expect(page.locator("#toc-juz tr.chapter")).toHaveCount(30);
    await expect(mode).toHaveValue("/quran");
  }
});

for (const width of [390, 1440]) {
  test("Quran TOC filters keep their dimensions at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/quran");
    const shelf = page.locator(".library-shelf");
    for (const [name, query] of [["Search books", "khattab"], ["Search juz", "Juz 24"]]) {
      const input = page.getByRole("searchbox", { name, exact: true });
      const dimensions = () => input.evaluate(el => [el, el.parentElement!].map(node =>
        [node.clientWidth, node.clientHeight]));
      const initial = await dimensions();
      await input.fill(query);
      await expect(input.locator("..").getByRole("button")).toBeVisible();
      expect(await dimensions()).toEqual(initial);
      if (name === "Search juz") {
        await expect(shelf).toBeHidden();
        await expect(page.locator("#toc-juz tr.chapter")).toHaveCount(1);
      } else {
        await expect(shelf.locator("a").first()).toBeVisible();
        await expect(shelf.locator(".library-deck-controls")).toBeHidden();
      }
      await input.locator("..").getByRole("button").click();
      await expect(input).toHaveValue("");
      await expect(shelf.locator(".library-deck-controls")).toBeVisible();
      expect(await dimensions()).toEqual(initial);
    }
  });
}

test("Hadith catalog highlights, group links and filtered return", async ({ page }) => {
  await page.goto("/books");
  const shelf = page.getByRole("navigation", { name: "Book shelf" });
  await expect(shelf.locator("a").first()).toHaveAttribute("href", "/nawawi40");
  await page.getByRole("button", { name: "Next book" }).click();
  await expect(shelf.locator('[data-position="center"]')).toHaveAttribute("href", "/ibnrajab50");
  await expect(page.getByRole("navigation", { name: "Books by group" }).getByRole("link", { name: "Bukhari", exact: true }).first()).toHaveAttribute("href", "/bukhari");
  const search = page.getByRole("searchbox", { name: "Search books in this collection" });
  await search.fill("البخاري");
  const entry = page.locator(".book-catalog-entry").filter({ has: page.locator('a[href="/adab"]') });
  await entry.getByRole("button").click();
  await page.getByRole("dialog").getByRole("link", { name: "Beginner Books" }).click();
  await expect(search).toHaveValue("البخاري");
  await expect(page.locator(".book-catalog-entry")).toHaveCount(1);
  await entry.getByRole("link").click();
  await expect(page).toHaveURL(/\/adab$/);
  await page.goBack();
  await expect(search).toHaveValue("البخاري");
  await expect(entry).toBeVisible();
  await search.fill("no-such-book-xyz");
  await expect(page.getByText("No books match your search.", { exact: true }).last()).toBeVisible();
  await page.getByRole("button", { name: "Clear book filter" }).click();
  await page.getByRole("button", { name: "Beginner Books" }).click();
  await expect(shelf).toBeVisible();
});

test("Mushaf collection opens with previously cached book records", async ({ page }) => {
  await page.route("**/api/v1/catalog/mushaf*", async route => {
    const response = await route.fetch();
    const catalog = await response.json();
    for (const book of catalog.books) delete book.railName;
    await route.fulfill({ json: catalog });
  });
  await page.goto("/books");
  await page.getByRole("navigation", { name: "Book collections" }).getByRole("link", { name: "Mushaf" }).click();
  const rail = page.getByRole("navigation", { name: "Books by group" });
  await expect(rail.getByRole("link")).toHaveText(["Mushaf Indo-Pak", "Mushaf Uthmani", "Mushaf Warsh"]);
  await expect(rail.getByRole("link", { name: "Mushaf Warsh" })).toHaveAttribute("href", "/quran/page/1?script=warsh");
});

test("Mushaf search and page navigation keep the reader inside the fullscreen book", async ({ page }) => {
  await page.goto("/quran/page/2");
  await page.locator('[data-mushaf-page="2"]').getByRole("button", { name: "Open full-screen book" }).click();
  const book = page.getByRole("dialog", { name: "Full-screen Mushaf" });
  await expect(book.getByRole("button", { name: "Previous spread" })).toBeDisabled();
  await book.getByRole("button", { name: "Search Quran" }).last().click();
  const search = page.getByRole("dialog", { name: "Search Quran", exact: true });
  await search.getByRole("textbox", { name: "Search Quran" }).fill("2:255");
  await search.getByRole("link", { name: /2:255/ }).first().click();
  await expect(book.locator('[data-mushaf-page="42"] .quran-study-selected').first()).toBeVisible();
  await book.getByRole("button",{name:"Choose a Mushaf page. Current page 42."}).click();
  const drawer = page.getByRole("dialog",{name:"Navigate Quran"});
  await drawer.getByRole("link",{name:"Page 58",exact:true}).click();
  await expect(book.locator('[data-mushaf-page="58"]')).toBeVisible();
  await book.getByRole("slider").fill("604");
  await expect(book.getByRole("button",{name:"Next spread"})).toBeDisabled();
  await book.getByRole("button",{name:"Close full-screen Mushaf"}).click();
  await expect(page).toHaveURL(/\/quran\/page\/604$/);
});

test("Phone Mushaf keeps printed lines and opens the selected ayah's translations", async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto("/quran/page/2");
  const sheet=page.locator('[data-mushaf-page="2"]');
  await expect(sheet.locator(".quran-mushaf-ayah-line")).toHaveCount(6);
  await expect(sheet.locator(".quran-mushaf-opener")).toBeHidden();
  await expect(sheet.getByRole("link",{name:"Scripture guides those who heed the unseen"})).toHaveAttribute("href","/quran/2/1");
  await sheet.getByRole("button",{name:"Ayah actions for Quran 2:3",exact:true}).click();
  await page.getByRole("menuitem",{name:"Translations"}).click();
  await expect(page.getByRole("dialog").getByText("Translations of Quran 2:3").first()).toBeVisible();
});
