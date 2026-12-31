import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Commands");
  await page.getByRole("textbox", { name: "Live Markdown note" }).click();
});
test("Help shows all matches or a selected guide and restores the caret", async ({
  page,
}) => {
  const editor = page.locator(".cm-content"),
    help = page.locator(".slash-help");
  await page.keyboard.type("Before  after");
  await page.keyboard.press("Home");
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.type("/help footnotes");
  await expect(page.locator(".note-slash")).toContainText("Links & footnotes");
  await page.keyboard.press("Enter");
  await expect(help.locator("input")).toHaveValue("footnotes");
  await expect(help).toContainText("Markdown guide");
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await page.keyboard.type("/help footnotes");
  await page
    .locator(".note-slash button")
    .filter({ hasText: "Links & footnotes" })
    .click();
  await expect(help.locator("article h2")).toHaveText("Links & footnotes");
  await help.getByText("Close", { exact: true }).click();
  await page.keyboard.type("text");
  await expect(editor).toHaveText("Before text after");
});
test("source scopes and formats stay separate on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const menu = page.locator(".note-slash"),
    editor = page.locator(".cm-content");
  for (const [term, area] of [
    ["/q patience", "quran"],
    ["/h bukhari 1", "hadith"],
  ]) {
    const response = page.waitForResponse(
      (r) =>
        r.url().includes("/search/suggestions?") &&
        r.url().includes("q=" + term.slice(3).replace(" ", "+")),
    );
    await page.keyboard.type(term);
    const result = await response;
    expect(new URL(result.url()).searchParams.get("corpus")).toBe(area);
    const items = (await result.json()).items;
    expect(items.length).toBeGreaterThan(0);
    expect(
      items.every(
        (row: { type: string }) =>
          row.type.toLowerCase() === (area === "quran" ? "ayah" : "hadith"),
      ),
    ).toBeTruthy();
    const format = menu.locator("select");
    await expect(format).toHaveValue("arabic");
    await format.selectOption("reference");
    await menu.locator(".slash-list button").first().click();
    await expect(menu).toBeHidden();
    await page.keyboard.press("Enter");
  }
  await expect(editor).toContainText("Bukhari 1");
  await page.keyboard.type("/q 2:153-154");
  await expect(menu.locator("select")).toHaveValue("reference");
  await expect(menu).toContainText("Quran 2:153-154");
  await page.keyboard.press("Enter");
  await expect(editor).toContainText("al-Baqarah 2:153-154");
});
test("literal slash, Escape, note links and formatting", async ({ page }) => {
  const menu = page.locator(".note-slash"),
    editor = page.locator(".cm-content");
  await page.keyboard.type("https://example.org/q");
  await expect(menu).toBeHidden();
  await page.keyboard.type(" /");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.keyboard.press("Enter");
  await page.keyboard.type("/note Sampler");
  await expect(menu).toContainText("Notebook Sampler");
  await page.keyboard.press("Enter");
  await expect(editor).toContainText("Notebook Sampler");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/h2");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Heading");
  await expect(editor).toContainText("## Heading");
});

test("a late source response cannot overwrite a moved caret", async ({
  page,
}) => {
  const editor = page.locator(".cm-content");
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/notebook/reference-text?**", async (route) => {
    await pending;
    await route.fulfill({ json: { markdown: "late quotation" } });
  });
  await page.keyboard.type("Draft /q 2:153");
  await expect(page.locator(".note-slash")).toContainText("Quran 2:153");
  const request = page.waitForRequest("**/notebook/reference-text?**");
  await page.keyboard.press("Enter");
  await request;
  await page.keyboard.press("Home");
  await expect(page.locator(".note-slash")).toBeHidden();
  const response = page.waitForResponse("**/notebook/reference-text?**");
  resume();
  await response;
  await page.keyboard.type("My ");
  await expect(editor).toHaveText("My Draft /q 2:153");
});

test("Escape keeps subsequent prose private and a new slash starts fresh", async ({
  page,
}) => {
  const menu = page.locator(".note-slash");
  const terms: string[] = [];
  await page.route("**/search/suggestions?**", (route) => {
    terms.push(new URL(route.request().url()).searchParams.get("q")!);
    return route.fulfill({ json: { items: [] } });
  });
  await page.keyboard.type("/q ");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.type("personal reminder /help footnotes");
  await expect(menu).toContainText("Links & footnotes");
  await page.keyboard.press("Enter");
  await expect(page.locator(".slash-help input")).toHaveValue("footnotes");
  expect(terms).toEqual([]);
  await expect(page.locator(".cm-content")).toContainText(
    "/q personal reminder",
  );
});

test("one Down moves past the highlighted command and divider survives typing", async ({
  page,
}) => {
  const menu = page.locator(".note-slash");
  await page.keyboard.type("/");
  await page.keyboard.press("ArrowDown");
  await expect(menu.locator(".active")).toContainText("Search Hadith");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/divider");
  await page.keyboard.press("Enter");
  await page.keyboard.type("After");
  await expect(page.locator(".cm-content")).toContainText("After");
  await expect(page.locator(".cm-content hr")).toHaveCount(1);
});

test("Arabic numerals and en dash identify an ayah range", async ({ page }) => {
  await page.keyboard.type("/q ");
  await page.keyboard.insertText("٢:١٥٣–١٥٤");
  await expect(page.locator(".note-slash")).toContainText("Quran 2:153-154");
});

test("Arabic is inserted by default and an explicit bilingual preference survives", async ({
  page,
}) => {
  const menu = page.locator(".note-slash"),
    editor = page.locator(".cm-content");
  await page.keyboard.type("/q 2:153");
  await page.keyboard.press("Enter");
  await expect(editor).toContainText("﴿");
  await expect(editor).not.toContainText("al-Baqarah");
  await page.keyboard.type("/h bukhari 1");
  await expect(menu.locator(".slash-list button").first()).toContainText(
    "Bukhari",
  );
  await page.keyboard.press("Enter");
  await expect(editor).toContainText("«");
  await expect(editor).not.toContainText("Bukhari 1");
  await page.keyboard.type("/q 2:154");
  await menu.locator("select").selectOption("both");
  await page.keyboard.press("Enter");
  await expect(editor).toContainText("al-Baqarah 2:154");
  await page.keyboard.type("/q 2:155");
  await expect(menu.locator("select")).toHaveValue("both");
});

test("/? opens Help and searches phrases without intercepting URL queries", async ({
  page,
}) => {
  const help = page.locator(".slash-help");
  await page.keyboard.type("https://example.org/?q=test");
  await expect(page.locator(".note-slash")).toBeHidden();
  await page.keyboard.type(" /?");
  await page.keyboard.press("Enter");
  await expect(help).toBeVisible();
  await expect(help.locator("input")).toHaveValue("");
  await page.keyboard.press("Escape");
  await page.keyboard.type("/? footnotes");
  await expect(page.locator(".note-slash")).toContainText("Links & footnotes");
  await page.keyboard.press("Enter");
  await expect(help.locator("input")).toHaveValue("footnotes");
  await expect(help).toContainText("Markdown guide");
  await page.keyboard.press("Escape");
  await expect(page.locator(".cm-content")).toHaveText(
    "https://example.org/?q=test",
  );
});

test("source suggestions wait for Load more and reset when the term changes", async ({
  page,
}) => {
  const menu = page.locator(".note-slash");
  const hits = menu.locator(".slash-list button:not(.slash-more)");
  const offsets: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith("/search/suggestions"))
      offsets.push(url.searchParams.get("offset")!);
  });
  await page.keyboard.type("/h faith");
  await expect(hits).toHaveCount(25);
  const more = menu.locator(".slash-more");
  await more.scrollIntoViewIfNeeded();
  expect(offsets).toEqual(["0"]);
  await more.click();
  await expect(hits).toHaveCount(50);
  await expect(hits.nth(25)).toHaveClass(/active/);
  expect(offsets).toEqual(["0", "25"]);
  await page.keyboard.type("fulness");
  await expect(hits.nth(25)).toHaveCount(0);
  await expect.poll(() => offsets).toEqual(["0", "25", "0"]);
});

test("Arabic menu, source aliases and punctuation on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const menu = page.locator(".note-slash"),
    editor = page.locator(".cm-content");
  await page.keyboard.insertText("هل هذا سؤال");
  await page.keyboard.insertText("؟");
  await expect(menu).toBeHidden();
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("؟");
  await expect(menu).toHaveAttribute("dir", "rtl");
  await expect(menu).toContainText("البحث في القرآن");
  await expect(menu).not.toContainText("Search Quran");
  await menu.getByText("البحث في القرآن", { exact: true }).click();
  await expect(editor).toContainText("/قرآن");
  await page.keyboard.insertText("٢:١٥٣");
  await expect(menu.locator("select")).toHaveValue("arabic");
  await page.keyboard.press("Enter");
  await expect(editor).toContainText("﴿");
  await page.keyboard.type("/");
  await page.keyboard.insertText("ح البخاري ١");
  await expect(menu.locator(".slash-list button").first()).toContainText(
    "الْجَامِعُ",
  );
  await page.keyboard.press("Enter");
  await expect(editor).toContainText("«");
  await expect(editor).toContainText("هل هذا سؤال؟");
});
test("Arabic spelling, headings, Help and English switching", async ({
  page,
}) => {
  const menu = page.locator(".note-slash"),
    editor = page.locator(".cm-content");
  for (const alias of ["ق", "قران", "قُرْآن"]) {
    await page.keyboard.type("/");
    await page.keyboard.insertText(alias + " ٢:١٥٣");
    await expect(menu).toContainText("القرآن 2:153");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
  }
  await page.keyboard.insertText("؟");
  await page.keyboard.insertText("ع٢");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("عنوان");
  await expect(editor).toContainText("## عنوان");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await page.keyboard.insertText("س حاشية");
  await expect(menu).toContainText("إدراج حاشية");
  await page.keyboard.press("Enter");
  await expect(page.locator(".slash-help")).toHaveAttribute("dir", "rtl");
  await expect(page.locator(".slash-help")).toContainText("إدراج حاشية");
  await page.keyboard.press("Escape");
  await page.keyboard.type("/q ");
  await expect(menu).toHaveAttribute("dir", "ltr");
  await expect(menu).toContainText("Arabic only");
});

test("slash follows the reported keyboard layout and explicit commands override it", async ({
  page,
}) => {
  await page.evaluate(() =>
    Object.defineProperty(navigator, "keyboard", {
      configurable: true,
      value: { getLayoutMap: async () => new Map([["KeyA", "ش"]]) },
    }),
  );
  const menu = page.locator(".note-slash");
  await page.keyboard.type("/");
  await expect(menu).toHaveAttribute("dir", "rtl");
  await expect(menu).toContainText("البحث في الحديث");
  await page.keyboard.type("h ");
  await expect(menu).toHaveAttribute("dir", "ltr");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "keyboard", { value: undefined }),
  );
  await page.keyboard.type("/");
  await page.keyboard.insertText("م Notebook");
  await expect(menu).toContainText("Notebook Sampler");
  await page.keyboard.press("Enter");
  await expect(page.locator(".cm-content")).toContainText("Notebook Sampler");
});

test("table picker starts at 3 by 3, supports arrows, and selects the first heading", async ({
  page,
}) => {
  const editor = page.locator(".cm-content"),
    menu = page.locator(".note-slash");
  await page.keyboard.type("/table");
  await expect(menu).toHaveCSS("background-color", "rgb(240, 246, 255)");
  await page.keyboard.press("Enter");
  await expect(menu.locator(".slash-cells .selected")).toHaveCount(9);
  await page.keyboard.press("ArrowDown");
  await expect(menu.locator("output")).toHaveText("3 columns × 4 rows");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Source");
  await editor.press("ControlOrMeta+End");
  await expect(editor.locator("th")).toHaveText([
    "Source",
    "Column 2",
    "Column 3",
  ]);
  await expect(editor.locator("tr")).toHaveCount(4);
  await expect(menu).toBeHidden();
});

test("quick table dimensions bypass the picker and invalid sizes keep the command", async ({
  page,
}) => {
  const editor = page.locator(".cm-content");
  await page.keyboard.type("/table 2x5");
  await page.keyboard.press("Enter");
  await expect(page.locator(".slash-table")).toBeHidden();
  await editor.press("ControlOrMeta+End");
  await expect(editor.locator("th")).toHaveCount(2);
  await expect(editor.locator("tr")).toHaveCount(5);
  await page.keyboard.type("/table 0x5");
  await page.keyboard.press("Enter");
  await expect(page.locator(".note-slash [role=status]")).toContainText("1–50");
  await page.keyboard.press("Escape");
  await expect(editor).toContainText("/table 0x5");
});

test.describe("table grid on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 780 } });
  test("Arabic tap, dismissal and quick dimensions", async ({ page }) => {
    const editor = page.locator(".cm-content");
    await page.keyboard.insertText("؟");
    await page.keyboard.insertText("جدول");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(editor).toContainText("؟جدول");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("؟");
    await page.keyboard.insertText("جدول");
    await page.locator(".note-slash .active").tap();
    await page.getByRole("button", { name: "الأعمدة ٢ × الصفوف ٣" }).tap();
    await editor.press("ControlOrMeta+End");
    await expect(editor.locator("th")).toHaveText(["عمود ١", "عمود ٢"]);
    await expect(editor.locator("tr")).toHaveCount(3);
    await page.keyboard.type("/");
    await page.keyboard.insertText("جدول ٣×٤");
    await page.keyboard.press("Enter");
    await editor.press("ControlOrMeta+End");
    await expect(editor.locator("table").nth(1).locator("tr")).toHaveCount(4);
  });
});

test("writing commands render editable blocks and leave inline prose intact", async ({
  page,
}) => {
  const editor = page.locator(".cm-content");
  for (const [command, selector] of [
    ["toggle", "details summary"],
    ["callout", ".markdown-callout-note"],
    ["warning", ".markdown-callout-warning"],
    ["tip", ".markdown-callout-tip"],
    ["code", "pre code"],
    ["definition", "dl dt"],
  ]) {
    await page.keyboard.type("/" + command);
    await page.keyboard.press("Enter");
    await page.keyboard.type("Example");
    await editor.press("ControlOrMeta+End");
    await expect(editor.locator(selector).last()).toContainText("Example");
  }
  await page.keyboard.type("Reading /highlight");
  await page.keyboard.press("Enter");
  await page.keyboard.type("today");
  await expect(editor).toContainText("Reading ==today==");
});

test("private command splits a paragraph and omits only the annotation from print", async ({
  page,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const editor = page.locator(".cm-content");
  await page.keyboard.type("Visible  ending");
  await page.keyboard.press("Home");
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.type("/private");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Internal check");
  await editor.press("ControlOrMeta+a");
  await editor.press("ControlOrMeta+c");
  const markdown = await page.evaluate(() => navigator.clipboard.readText());
  expect(markdown).toContain("%%\nInternal check\n%%");
  const result = await page.request.post("/api/v1/notebook/print", {
    headers: {
      Origin: new URL(page.url()).origin,
      "X-Requested-With": "XmlHttpRequest",
    },
    data: { markdown },
  });
  const { html } = await result.json();
  expect(html).toContain("Visible");
  expect(html).toContain("ending");
  expect(html).not.toContain("Internal check");
});

for (const arabic of [false, true]) {
  test(
    "menu and Help share all command groups in " +
      (arabic ? "Arabic" : "English"),
    async ({ page }) => {
      const categories = arabic
        ? ["البحث", "العناصر الأساسية", "التنسيق", "الوسائط", "متقدم"]
        : ["Research", "Basic blocks", "Formatting", "Media", "Advanced"];
      const menu = page.locator(".note-slash"),
        help = page.locator(".slash-help");
      await page.keyboard.insertText(arabic ? "؟" : "/");
      await expect(menu.locator(".slash-category")).toHaveText(categories);
      const labels = await menu
        .locator(".slash-list button small")
        .allTextContents();
      expect(new Set(labels).size).toBe(36);
      for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowDown");
      await expect(menu.locator(".active small")).toContainText(
        arabic ? "جدول" : "/table",
      );
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Enter");
      await expect(help).toBeVisible();
      await help.locator(".slash-more").click();
      await expect(help.locator(".slash-category").nth(4)).toHaveText(
        categories[4],
      );
      const entries = await help
        .locator(".slash-list button:not(.slash-more)")
        .allTextContents();
      expect(
        entries.slice(0, 36).map((title) => title.split(" — ")[0]),
      ).toEqual(labels);
      await help.locator("input").fill(categories[3]);
      const first = help
        .locator(".slash-list button")
        .filter({ hasText: arabic ? "صورة" : "/image" })
        .first();
      await first.click();
      await expect(help.locator("article p")).toContainText(
        arabic ? "جهازك" : "device",
      );
    },
  );
}

test("moving within and returning to a command preserves its full inline range", async ({
  page,
}) => {
  const menu = page.locator(".note-slash");
  await page.keyboard.type("Before  after");
  await page.keyboard.press("Home");
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.type("/help footntes");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  await expect(menu).toBeVisible();
  await page.keyboard.type("o");
  await expect(menu).toContainText("Links & footnotes");
  await page.keyboard.press("End");
  await expect(menu).toBeHidden();
  await page.keyboard.press("Home");
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowRight");
  await expect(menu).toContainText("Links & footnotes");
  await page.keyboard.press("Enter");
  await expect(page.locator(".slash-help input")).toHaveValue("footnotes");
  await expect(page.locator(".cm-content")).toHaveText("Before  after");
});

test("a click inside a source query retains results until Escape", async ({
  page,
}) => {
  const terms: string[] = [];
  await page.route("**/search/suggestions?**", (route) => {
    terms.push(new URL(route.request().url()).searchParams.get("q")!);
    return route.fulfill({
      json: {
        items: [{ type: "Ayah", ref: "quran:2:153", label: "Patience result" }],
      },
    });
  });
  const menu = page.locator(".note-slash");
  await page.keyboard.type("/q patience");
  await expect(menu).toContainText("Patience result");
  await page
    .locator(".cm-line")
    .first()
    .click({ position: { x: 36, y: 8 } });
  await expect(menu).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.keyboard.press("End");
  await expect(menu).toBeHidden();
  expect(terms).toEqual(["patience"]);
});
