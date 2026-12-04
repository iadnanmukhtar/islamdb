import { test, expect } from "@playwright/test";

for (const width of [390, 1280]) {
  test(
    "edit Markdown markers in place and retain the draft at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.addInitScript(() =>
        sessionStorage.setItem("sunnah-seen", "1"),
      );
      await page.goto("/notebook?title=Beta");
      const dialog = page.getByRole("dialog", { name: "Personal note" });
      await dialog.getByRole("button", { name: "Beta editor" }).click();
      const editor = dialog.getByRole("textbox", {
        name: "Live Markdown note",
      });
      const source =
        "**first** then __العربية__ and \\*literal\\*\n\n# Section\n\nEnd";
      await editor.fill(source);
      await expect(editor.locator("strong")).toHaveText("first");
      await expect(editor.locator("u")).toHaveText("العربية");
      await expect(editor.locator("h1,h2")).toHaveText("Section");
      await expect(dialog.locator(".notebook-edit-body textarea")).toHaveCount(
        0,
      );
      await editor.locator("strong").click();
      await expect(editor).toContainText("**first**");
      await expect(editor.locator("u")).toHaveText("العربية");
      await page.keyboard.press("Home");
      await page.keyboard.press("Delete");
      await page.keyboard.press("Delete");
      await expect(editor).toContainText("first** then");
      await page.keyboard.press("ControlOrMeta+z");
      await expect(editor).toContainText("**first**");
      await editor.getByRole("heading").click();
      await expect(editor).toContainText("# Section");
      await expect(editor.locator("strong")).toHaveText("first");
      await page.keyboard.press("End");
      await page.keyboard.insertText(" two");
      await dialog.getByRole("button", { name: "Beta editor" }).click();
      await dialog.getByLabel("Switch to Markdown editing").click();
      await expect(dialog.locator("#notebook-editor")).toHaveValue(
        source.replace("Section", "Section two"),
      );
    },
  );
}

test("Obsidian-style typing, emphasis markers and individual list bullets", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Live%20typing");
  const dialog = page.getByRole("dialog", { name: "Personal note" });
  await dialog.getByRole("button", { name: "Beta editor" }).click();
  const editor = dialog.getByRole("textbox", { name: "Live Markdown note" });
  await expect(editor).toBeFocused();
  await page.keyboard.type("**bold");
  await expect(editor.locator("strong")).toHaveText("**bold**");
  await page.keyboard.type("**");
  await page.keyboard.press("Enter");
  await expect(editor.locator("strong")).toHaveText("bold");
  await page.keyboard.type("_italics_");
  await expect(editor.locator("em")).toHaveText("_italics_");
  await page.keyboard.press("Enter");
  await expect(editor.locator("em")).toHaveText("italics");
  await page.keyboard.type("- bullet 1");
  await page.keyboard.press("Enter");
  await page.keyboard.type("bullet 2");
  await expect(editor.locator(".notebook-live-bullet")).toHaveCount(1);
  await page.keyboard.press("Home");
  await expect(editor).toContainText("- bullet 2");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Delete");
  await expect(editor.locator(".notebook-live-bullet")).toHaveCount(1);
  await editor.locator("strong").click();
  await expect(editor.locator("strong")).toHaveText("**bold**");
  await dialog.getByRole("textbox", { name: "Title", exact: true }).focus();
  await expect(editor.locator("strong")).toHaveText("bold");
  await page.reload();
  await expect(
    dialog.getByRole("button", { name: "Beta editor" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(editor).toContainText("bullet 2");
});

test("multiline blocks, inline code and incomplete markers retain their source", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Blocks");
  const dialog = page.getByRole("dialog", { name: "Personal note" });
  await dialog.getByRole("button", { name: "Beta editor" }).click();
  const editor = dialog.getByRole("textbox", { name: "Live Markdown note" });
  const source =
    "| A | B |\n| --- | --- |\n| left | right |\n\n```js\nconst a = '**literal**';\n```\n\n`**literal**` and ==highlight== and **incomplete\n\nEnd";
  await editor.fill(source);
  await expect(editor.locator("table")).toContainText("right");
  await expect(editor.locator("pre")).toContainText("**literal**");
  await expect(editor.locator("mark")).toHaveText("highlight");
  await expect(editor).toContainText("**incomplete");
  await editor.getByText("right", { exact: true }).click();
  await expect(editor).toContainText("| left | right |");
  await page.keyboard.press("End");
  await page.keyboard.type(" ");
  await dialog.getByRole("button", { name: "Beta editor" }).click();
  // Advanced blocks can open the classic editor directly in source mode.
  const classic = dialog.locator("#notebook-editor");
  if (!(await classic.isVisible()))
    await dialog.getByLabel("Switch to Markdown editing").click();
  await expect(classic).toHaveValue(
    source.replace("| left | right |", "| left | right | "),
  );
});

for (const width of [390, 1280]) {
  test(
    "clicks and source line numbers stay aligned after rendered blocks at " +
      width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript(() =>
        sessionStorage.setItem("sunnah-seen", "1"),
      );
      await page.goto("/notebook?title=Line%20positions");
      const dialog = page.getByRole("dialog", { name: "Personal note" });
      await dialog.getByRole("button", { name: "Beta editor" }).click();
      const editor = dialog.getByRole("textbox", {
        name: "Live Markdown note",
      });
      const longLine = "Wrapped words ".repeat(28);
      const quotes = Array.from(
        { length: 8 },
        (_, i) => "> Quote " + i + "\n\nLine " + i,
      );
      await editor.fill(
        [longLine, "", "> A\n> B", "", quotes.join("\n\n"), "", "Tail"].join(
          "\n",
        ),
      );
      const numbers = dialog.locator(
        ".cm-lineNumbers .cm-gutterElement:visible",
      );
      const first = editor.locator(".cm-line").first();
      expect((await first.boundingBox())!.height).toBeGreaterThan(
        2 *
          (await first.evaluate((el) =>
            parseFloat(getComputedStyle(el).lineHeight),
          )),
      );
      await expect(numbers.filter({ hasText: /^1$/ })).toHaveCount(1);
      await expect(numbers.filter({ hasText: /^3–4$/ })).toHaveCount(1);
      await editor.getByText("Line 5", { exact: true }).click();
      await page.keyboard.press("End");
      await page.keyboard.insertText(" edited");
      await expect(
        editor.getByText("Line 5 edited", { exact: true }),
      ).toBeVisible();
      // The click on the empty second line must be usable via its number, too.
      await numbers.filter({ hasText: /^2$/ }).click();
      await page.keyboard.insertText("Second line");
      await expect(editor.locator(".cm-line").nth(1)).toHaveText("Second line");
    },
  );
}

test("nested bullets retain source indentation and reveal whitespace on the active line", async ({
  page,
}) => {
  await page.goto("/notebook?title=Indented%20bullets");
  const dialog = page.getByRole("dialog", { name: "Personal note" });
  await dialog.getByRole("button", { name: "Beta editor" }).click();
  const editor = dialog.getByRole("textbox", { name: "Live Markdown note" });
  const source =
    "- Parent\n  - Child  item  \n    - **Grand**\n  - [x] Done\n- Other\n\n- Tabs\n\t- Tabbed\n\nTail";
  await editor.fill(source);
  const lines = editor.locator(".cm-line");
  await expect(lines.nth(1).locator(".notebook-live-bullet")).toHaveText("◦");
  await expect(lines.nth(2).locator("strong")).toHaveText("Grand");
  await expect(lines.nth(2).locator(".notebook-live-bullet")).toHaveText("▪");
  await expect(lines.nth(3)).toContainText("☑");
  await lines.nth(1).click();
  await expect(lines.nth(1)).toHaveText("  - Child  item  ", {
    useInnerText: false,
  });
  await expect(lines.nth(1).locator(".cm-highlightSpace")).toHaveCount(7);
  await page.keyboard.press("Shift+Tab");
  await expect.poll(() => lines.nth(1).textContent()).toBe("- Child  item  ");
  await page.keyboard.press("Tab");
  await expect.poll(() => lines.nth(1).textContent()).toBe("  - Child  item  ");
  await lines.nth(7).click();
  await expect(lines.nth(7).locator(".cm-highlightTab")).toHaveCount(1);
  await expect(lines.nth(1).locator(".cm-highlightSpace")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Beta editor" }).click();
  if (!(await dialog.locator("#notebook-editor").isVisible()))
    await dialog.getByLabel("Switch to Markdown editing").click();
  await expect(dialog.locator("#notebook-editor")).toHaveValue(source);
});

test("opening a saved note from the Notebook list survives a slow or failed detail request", async ({
  page,
}) => {
  const note = {
    source_key: "general:open-test",
    source_title: "General note",
    source_url: "/notebook",
    title: "Saved note",
    markdown: "Previously saved text",
    version: 1,
  };
  await page.addInitScript(() => {
    localStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    );
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.route("**/api/v1/login/session", (r) =>
    r.fulfill({ json: { user: { uid: "fixture" } } }),
  );
  await page.route("**/api/v1/notebook?**", (r) =>
    r.fulfill({ json: { notes: [note], hasMore: false } }),
  );
  let finish!: () => void;
  const delayed = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/v1/study/notes?source=**", async (r) => {
    await delayed;
    await r.fulfill({ status: 503, json: { error: "Service unavailable" } });
  });
  await page.goto("/notebook");
  const detail = page.waitForRequest("**/api/v1/study/notes?source=**");
  await page.getByRole("button", { name: "Open note: Saved note" }).click();
  await detail;
  const editor = page.getByRole("textbox", { name: "Live Markdown note" });
  try {
    await expect(editor).toHaveText(note.markdown);
    await expect(
      page.locator("dialog.notebook-note-dialog:modal"),
    ).toBeInViewport();
  } finally {
    finish();
  }
  await expect(
    page.getByRole("dialog", { name: "Personal note" }),
  ).toContainText("temporarily unavailable");
  await expect(editor).toHaveText(note.markdown);
});

test("reopen a device draft from its Notebook card", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Device%20draft");
  const editor = page.getByRole("textbox", { name: "Live Markdown note" });
  await editor.fill("Saved on this device");
  await expect(
    page.getByRole("dialog", { name: "Personal note" }),
  ).toContainText("Saved on this device.");
  await page.goto("/notebook");
  await page.getByRole("button", { name: "Open note: Device draft" }).click();
  await expect(editor).toHaveText("Saved on this device");
});

test("the newline marker stays inside the active blank line", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Blank%20lines");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("Text\n\n\n# Next heading");
  const client = await page.context().newCDPSession(page);
  for (const index of [1, 2]) {
    const line = editor.locator(".cm-line").nth(index);
    await line.click();
    await expect(line).toHaveClass(/notebook-live-line-end/);
    const bounds = await line.boundingBox();
    const { root } = await client.send("DOM.getDocument");
    const { nodeId } = await client.send("DOM.querySelector", {
      nodeId: root.nodeId,
      selector: ".notebook-live-line-end",
    });
    const { node } = await client.send("DOM.describeNode", { nodeId });
    const marker = node.pseudoElements!.find((p) =>
      ["before", "after"].includes(p.pseudoType!),
    )!;
    const { model } = await client.send("DOM.getBoxModel", {
      backendNodeId: marker.backendNodeId,
    });
    const center = (model.border[1] + model.border[5]) / 2;
    expect(center).toBeGreaterThan(bounds!.y);
    expect(center).toBeLessThan(bounds!.y + bounds!.height);
  }
});

test("find and replace searches literal Markdown and supports undo", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/notebook?title=Search");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("A.b a.b axb");
  const search = page.getByRole("button", { name: "Find and replace" });
  await expect(search).toBeInViewport();
  await search.click();
  const modal = page.getByRole("dialog", { name: "Find and replace" });
  const find = modal.getByRole("textbox", { name: "Find", exact: true });
  await expect(find).toBeFocused();
  await find.fill("a.b");
  await expect(modal.getByRole("status")).toHaveText("1 of 2");
  await find.press("Enter");
  await expect(modal.getByRole("status")).toHaveText("2 of 2");
  await modal.getByLabel("Match case").check();
  await expect(modal.getByRole("status")).toHaveText("1 of 1");
  await modal.getByLabel("Match case").uncheck();
  await modal.getByLabel("Replace with").fill("$1");
  await modal.getByRole("button", { name: "Replace all" }).click();
  await expect(editor).toHaveText("$1 $1 axb");
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await editor.press("ControlOrMeta+z");
  await expect(editor).toHaveText("A.b a.b axb");
  await editor.press("ControlOrMeta+f");
  await expect(find).toBeFocused();
  await find.fill("axb");
  await modal.getByLabel("Replace with").fill("");
  await modal.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(modal.getByRole("status")).toHaveText("No matches");
  await expect(editor).toHaveText("A.b a.b");
});

test("toolbar copies selected source and pastes over the selection", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
    let clipboard = "";
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          clipboard = value;
        },
        readText: async () => clipboard,
      },
    });
  });
  await page.goto("/notebook?title=Clipboard");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("alpha\nbeta");
  await editor.press("ControlOrMeta+Home");
  await editor.press("Shift+End");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await editor.press("ControlOrMeta+End");
  await editor.press("Shift+Home");
  await page.getByRole("button", { name: "Paste", exact: true }).click();
  await expect(editor.locator(".cm-line").last()).toHaveText("alpha");
});

test("Arabic uses the notebook preview's Kitab scale while editing", async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Arabic");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("English العربية\n\nالعربية");
  const live = editor.locator(".notebook-arabic");
  await expect(live).toHaveCount(2);
  const size = await live.first().evaluate(el => getComputedStyle(el).fontSize);
  await expect(live.last()).toHaveCSS("font-size", size);
  await expect(live.first()).toHaveCSS("font-family", /Kitab/);
  await page.getByLabel("Preview note").click();
  await expect(page.locator(".notebook-note-preview .notebook-arabic").first()).toHaveCSS("font-size", size);
});

test("blockquotes retain their side border in rendered and editable lines", async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Quotes");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("> First line\n> Second line\n\n> العربية\n\n---\n\nEnd");
  await editor.press("ControlOrMeta+End");
  const quotes = editor.locator("blockquote");
  await expect(quotes).toHaveCount(2);
  await expect(quotes.first()).toHaveCSS("border-top-width", "0px");
  await expect(quotes.first()).toHaveCSS("border-left-width", "3px");
  await expect(quotes.last()).toHaveCSS("border-right-width", "3px");
  await expect(quotes.first().locator(".notebook-rich-line").first()).toHaveCSS("display", "block");
  await quotes.first().getByText("Second line").click();
  const active = editor.locator(".cm-line").filter({hasText: "> Second line"});
  await expect(active).toHaveCSS("border-inline-start-width", "3px");
  await expect(editor.locator("hr")).toHaveCount(1);
});

test("quoted heading levels change text size without creating note sections", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Quoted%20headings");
  const editor = page.getByLabel("Live Markdown note");
  const note = "# Real section\n\n> # Large quotation\n> Ordinary line\n> > ### Smaller quotation\n\nEnd";
  await editor.fill(note);
  await editor.press("ControlOrMeta+End");
  const heading = editor.getByText("Large quotation", {exact:true});
  const small = editor.getByText("Smaller quotation", {exact:true});
  const fontSize = (el: Element) => parseFloat(getComputedStyle(el).fontSize);
  expect(await heading.evaluate(fontSize)).toBeGreaterThan(await small.evaluate(fontSize));
  await expect(editor.getByRole("heading")).toHaveCount(1);
  await heading.click();
  await expect(editor.locator(".cm-line.notebook-quote-size-1")).toContainText("> # Large quotation");
  await page.getByLabel("Preview note").click();
  const preview = page.getByLabel("Note preview");
  await expect(preview.getByRole("heading")).toHaveCount(1);
  await expect(preview.locator("blockquote [data-heading-fold]")).toHaveCount(0);
  await expect(preview.locator("blockquote .notebook-quote-size-1")).toHaveText("Large quotation");
  await expect(preview.locator("blockquote .notebook-quote-size-3")).toHaveText("Smaller quotation");
  const printResponse = await page.request.post("/api/v1/notebook/print", {
    headers: {Origin: new URL(page.url()).origin}, data: {markdown: "@[toc]\n\n" + note},
  });
  expect(printResponse.ok()).toBe(true);
  const {html} = await printResponse.json();
  const output = await page.evaluate(markup => {
    const doc = new DOMParser().parseFromString(markup, "text/html");
    return [doc.querySelectorAll("blockquote :is(h1,h2,h3,h4,h5,h6)").length,
      doc.querySelector(".community-toc")?.textContent, doc.querySelector(".notebook-quote-size-3")?.textContent];
  },html);
  expect(output).toEqual([0,"ContentsReal section","Smaller quotation"]);
});

test("prophetic speech stays green and upright, and underscores render ordinary italics", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Emphasis");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("*Speech كلام* and _emphasis مائل_");
  for (const mode of ["editing", "at the caret", "preview"]) {
    if (mode === "at the caret") await editor.locator(".source-prophetic-speech").first().click();
    if (mode === "preview") await page.getByLabel("Preview note").click();
    const root = mode === "preview" ? page.getByLabel("Note preview") : editor;
    const speech = root.locator(".source-prophetic-speech").first();
    const italic = root.locator(".source-italic").first();
    await expect(speech).toHaveCSS("font-style", "normal");
    await expect(speech).toHaveCSS("color", "rgb(27, 123, 0)");
    await expect(italic).toHaveCSS("font-style", "italic");
    await expect(italic).not.toHaveCSS("color", "rgb(27, 123, 0)");
  }
});

test("plain references expand by button or Enter while later typing is preserved", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=References");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("See bukhari:1 and `bukhari:2` and [quran:1:2](/quran:1:2).");
  await expect(editor.getByRole("button", {name: /^Expand /})).toHaveCount(1);
  await page.route("**/notebook/reference-text?reference=bukhari%3A1", r =>
    r.fulfill({json:{markdown:"> Hadith quotation"}}));
  await editor.getByRole("button",{name:"Expand bukhari:1"}).click();
  await expect(editor).toContainText("Hadith quotation");
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/notebook/reference-text?reference=quran%3A1%3A1", async r => {
    await gate;
    await r.fulfill({json:{markdown:"> Ayah quotation"}});
  });
  await editor.fill("Opening");
  await editor.press("End");
  await editor.press("Enter");
  await page.keyboard.type("quran:1:1");
  const started = page.waitForRequest("**/notebook/reference-text?reference=quran%3A1%3A1");
  await editor.press("Enter");
  await started;
  try {
    await page.keyboard.type("Another thought.");
  } finally { finish(); }
  await expect(editor).toHaveText(/Opening.*Ayah quotation.*Another thought\./s);
});
