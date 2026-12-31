import { test, expect, type Locator } from "@playwright/test";

async function copySource(editor: Locator) {
  const page = editor.page();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await editor.press("ControlOrMeta+a");
  await editor.press("ControlOrMeta+c");
  return page.evaluate(() => navigator.clipboard.readText());
}

for (const width of [390, 1280]) {
  test(
    "edit Markdown markers in place and retain the draft at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.addInitScript(() =>
        sessionStorage.setItem("sunnah-seen", "1"),
      );
      await page.goto("/notebook?title=Live");
      const dialog = page.getByRole("dialog", { name: "Personal note" });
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
      expect(await copySource(editor)).toBe(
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
  await expect(dialog.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  await page.reload();
  await expect(
    dialog.getByRole("button", { name: "Live Markdown editor" }),
  ).toHaveCount(0);
  await expect(editor).toContainText("bullet 2");
});

test("multiline blocks, inline code and incomplete markers retain their source", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Blocks");
  const dialog = page.getByRole("dialog", { name: "Personal note" });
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
  expect(await copySource(editor)).toBe(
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
      await expect(numbers.filter({ hasText: /^3$/ })).toHaveCount(1);
      await expect(numbers.filter({ hasText: /^4$/ })).toHaveCount(1);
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
  expect(await copySource(editor)).toBe(source);
});

test("Tab writes Markdown indentation and formatted tables have a cell grid", async ({page}) => {
  await page.goto("/notebook?title=Indentation");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("10. Parent\n- Child");
  await editor.press("Tab");
  expect(await copySource(editor)).toBe("10. Parent\n    - Child");
  await editor.press("ArrowRight");
  await editor.press("Shift+Tab");
  expect(await copySource(editor)).toBe("10. Parent\n- Child");

  await editor.fill("Paragraph\n\n");
  await editor.press("Tab");
  await editor.press("Tab");
  await page.keyboard.insertText("code");
  expect(await copySource(editor)).toBe("Paragraph\n\n    code");
  await page.getByLabel("Save note").click();
  await expect(page.getByLabel("Note preview").locator("pre code")).toHaveText(/code/);
  await page.getByLabel("Note preview", {exact:true}).press("Enter");
  await editor.fill("| One | Two |\n| --- | --- |\n| A | B |\n\nEnd");
  for (const surface of [editor, page.getByLabel("Note preview")]) {
    if (surface !== editor) await page.getByLabel("Save note").click();
    const cells = surface.locator("tr > :is(th, td)");
    await expect(cells).toHaveCount(4);
    const table = surface.locator("table");
    await expect(table).toHaveCSS("border-top-width", "1px");
    await expect(table).toHaveCSS("overflow-x", "visible");
    await expect(table).toHaveCSS("overflow-y", "visible");
    expect(await table.evaluate(el => {
      const css = getComputedStyle(el);
      return [css.borderTopLeftRadius, css.borderTopRightRadius, css.borderBottomRightRadius, css.borderBottomLeftRadius]
        .every(radius => parseFloat(radius) > 0);
    })).toBe(true);
    await expect(cells.first()).toHaveCSS("border-inline-end-width", "1px");
    await expect(cells.first()).toHaveCSS("border-block-end-width", "1px");
  }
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
    localStorage.setItem("notebook-live-editor", "false"); // Previously opted out.
    localStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    );

    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.route("**/api/v1/login/session", (r) =>
    r.fulfill({ json: { user: { uid: "fixture" } } }),
  );
  await page.route("**/api/v1/notebook/cards", (r) =>
    r.fulfill({ json: { notes: [note], keys: [note.source_key] } }),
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
  ).toContainText("Showing a saved copy. Couldn’t check for newer edits.");
  await expect(editor).toHaveText(note.markdown);
});

test("reopen a device draft from its Notebook card", async ({ page }) => {
  await page.addInitScript(() => {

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
  await modal.getByRole("tab", { name: "Replace" }).click();
  await expect(find).toHaveValue("a.b");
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
  await expect(modal.getByRole("tab", { name: "Find" })).toHaveAttribute("aria-selected", "true");
  await expect(modal.getByLabel("Replace with")).toBeHidden();
  const go = modal.getByRole("button", { name: "Find", exact: true });
  await find.fill("missing");
  await expect(go).toBeDisabled();
  await find.fill("axb");
  await go.click();
  await expect(editor).toBeFocused();
  await expect(editor).toHaveText("A.b a.b axb");
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("axb");
  await editor.press("ControlOrMeta+f");
  await expect(find).toHaveValue("axb");
  await modal.getByRole("tab", { name: "Find" }).press("ArrowRight");
  await modal.getByLabel("Replace with").fill("");
  await modal.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(modal.getByRole("status")).toHaveText("No matches");
  await expect(editor).toHaveText("A.b a.b");
});

test("toolbar copies selected source and pastes over the selection", async ({
  page,
}) => {
  await page.addInitScript(() => {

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

    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Arabic");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("English العربية\n\nالعربية");
  const live = editor.locator(".notebook-arabic");
  await expect(live).toHaveCount(2);
  const size = await live.first().evaluate(el => getComputedStyle(el).fontSize);
  // Standalone RTL lines use 1.4em, mixed lines use 1.3em.
  const standalone = await live.last().evaluate(el => getComputedStyle(el).fontSize);
  expect(parseFloat(standalone) / parseFloat(size)).toBeCloseTo(1.4 / 1.3);
  await expect(live.first()).toHaveCSS("font-family", /Kitab/);
  await page.getByLabel("Save note").click();
  const preview = page.locator(".notebook-note-preview .notebook-arabic");
  await expect(preview.first()).toHaveCSS("font-size", size);
  await expect(preview.last()).toHaveCSS("font-size", standalone);
});

test("blockquotes retain their side border in rendered and editable lines", async ({page}) => {
  await page.addInitScript(() => {

    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.setViewportSize({width:390, height:850});
  await page.goto("/notebook?title=Quotes");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("> First line " + "long quotation ".repeat(5) +
    "\n> Second line\n>\n> > Nested line\n\n> العربية\n\n---\n\nEnd");
  await editor.press("ControlOrMeta+End");
  const quotes = editor.locator(".cm-line.notebook-live-quote");
  await expect(quotes).toHaveCount(5);
  await expect(quotes.first()).toHaveCSS("border-top-width", "0px");
  await expect(quotes.first()).toHaveCSS("border-left-width", "3px");
  await expect(quotes.last()).toHaveCSS("border-right-width", "3px");
  const numbers = page.locator(".cm-lineNumbers .cm-gutterElement:visible");
  await expect(numbers).toHaveText(Array.from({length:10}, (_, i) => String(i + 1)));
  await expect(quotes.nth(3)).toHaveCSS("--quote-depth","2");
  await quotes.nth(1).click();
  const active = editor.locator(".cm-line").filter({hasText: "> Second line"});
  await expect(active).toHaveCSS("border-inline-start-width", "3px");
  await expect(editor.locator("hr")).toHaveCount(1);
});

test("quoted heading levels change text size without creating note sections", async ({ page }) => {
  await page.addInitScript(() => {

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
  await expect(editor.locator(".cm-line.notebook-live-quote").filter({has: page.locator(".notebook-quote-size-1")})).toContainText("> # Large quotation");
  await page.getByLabel("Save note").click();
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

test("prophetic speech matches ordinary emphasis typography and renders green", async ({ page }) => {
  await page.addInitScript(() => {

    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Emphasis");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("*Speech كلام* and _emphasis مائل_");
  for (const mode of ["editing", "at the caret", "preview"]) {
    if (mode === "at the caret") await editor.locator(".source-prophetic-speech").first().click();
    if (mode === "preview") await page.getByLabel("Save note").click();
    const root = mode === "preview" ? page.getByLabel("Note preview") : editor;
    const speech = root.locator(".source-prophetic-speech").first();
    const italic = root.locator(".source-italic").first();
    await expect(speech).toHaveCSS("font-style", "italic");
    for (const property of ["font-family", "font-size", "font-weight"]) {
      const ordinary = await italic.evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property);
      await expect(speech).toHaveCSS(property, ordinary);
    }
    await expect(speech).toHaveCSS("color", "rgb(27, 123, 0)");
    const arabicSpeech = root.getByText("كلام", {exact:true});
    await expect(arabicSpeech).toHaveCSS("font-style", "normal");
    await expect(arabicSpeech).toHaveCSS("color", "rgb(27, 123, 0)");
    await expect(italic).toHaveCSS("font-style", "italic");
    await expect(italic).not.toHaveCSS("color", "rgb(27, 123, 0)");
  }
});

test("plain references expand by button or Enter while later typing is preserved", async ({ page }) => {
  await page.addInitScript(() => {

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

test("wiki links open their saved target and reference links open Notebook", async ({page}) => {
  await page.addInitScript(() => {

    sessionStorage.setItem("sunnah-seen", "1");
  });
  const editor = page.getByLabel("Live Markdown note");
  await page.goto("/notebook?title=Reading%20list");
  await editor.fill("Saved target body");
  await editor.press("Control+s");
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();

  const source = "[[Reading list]] and [[ Reading list | My sources | notes ]]. [[bukhari:1|Hadith reference]]\n\n[Notebook][destination]\n\n[destination]: /notebook\n\nEnd";
  const print = await page.request.post("/api/v1/notebook/print", {
    headers: {Origin: new URL(page.url()).origin}, data: {markdown: source},
  });
  expect(print.ok()).toBe(true);
  const printed = await page.evaluate(html => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return Array.from(doc.querySelectorAll("a"), a => [a.textContent, a.getAttribute("href")]);
  }, (await print.json()).html);
  expect(printed).toContainEqual(["Hadith reference", "/bukhari:1"]);
  expect(printed).toContainEqual(["My sources | notes", "/notebook?note=Reading%20list"]);
  for (const preview of [false, true]) {
    await page.goto("/notebook?title=Link%20check");
    await editor.fill(source);
    if (preview) await page.getByLabel("Save note").click();
    const root = preview ? page.getByLabel("Note preview") : editor;
    await expect(root.getByRole("link", {name:"Reading list"})).toHaveAttribute("href","/notebook?note=Reading%20list");
    await expect(root.getByRole("link", {name:"Hadith reference"})).toHaveAttribute("href","/bukhari:1");
    await root.getByRole("link", {name:"My sources | notes"}).click();
    await expect(editor).toContainText("Saved target body");
  }

  await page.goto("/notebook?title=Link%20check");
  await page.getByLabel("Save note").click();
  await page.getByLabel("Note preview").getByRole("link", {name:"Notebook", exact:true}).click();
  await expect(page.getByRole("dialog", {name:"Personal note"})).toHaveCount(0);
  await expect(page).toHaveURL(/\/notebook$/);
});

for (const width of [390, 1440]) test("table and glossary rows keep their own line numbers at " + width, async ({page}) => {
  await page.addInitScript(() => {

    sessionStorage.setItem("sunnah-seen","1");
  });
  await page.setViewportSize({width,height:900});
  await page.goto("/notebook?title=Rows");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("| Name | Details |\n| --- | --- |\n| Alpha | " + "Text ".repeat(12) +
    "|\n| Beta | Second row |\n\nGlossary term\n: First definition\n: Second definition\n\nEnd");
  const labels = page.locator(".cm-lineNumbers [data-note-line]");
  await expect(labels).toHaveText(["1","3","4","6","7","8"]);
  await expect.poll(() => editor.locator("[data-note-row]").evaluateAll(rows => {
    const labels = Array.from(document.querySelectorAll(".cm-lineNumbers [data-note-line]"));
    return rows.every((row,i) => Math.abs(row.getBoundingClientRect().top - labels[i].getBoundingClientRect().top) < 2);
  })).toBe(true);
  await labels.filter({hasText:/^1$/}).click();
  await page.keyboard.press("ArrowDown");
  await expect(editor.locator(".cm-line").filter({hasText:"| --- | --- |"})).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.type(" ");
  await editor.press("ControlOrMeta+End");
  await labels.filter({hasText:/^7$/}).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" updated");
  await editor.press("ControlOrMeta+End");
  await expect(editor.locator("dd").first()).toHaveText("First definition updated");
  for (const preview of [false,true]) {
    if (preview) await page.getByLabel("Save note").click();
    const root = preview ? page.getByLabel("Note preview") : editor;
    if (preview) await expect(page.locator(".notebook-line-numbers span")).toHaveCount(7);
    const definitions = root.locator("dd");
    await expect(definitions).toHaveCount(2);
    const left = (await definitions.first().boundingBox())!.x;
    expect(left).toBeGreaterThan((await root.locator("dt").boundingBox())!.x);
    expect((await definitions.last().boundingBox())!.x).toBe(left);
    await expect(definitions.first()).toHaveCSS("margin-bottom","0px");
  }
});

test("disclosure chevron toggles formatted content in editing and preview", async ({page}) => {
  await page.goto("/notebook?title=Disclosure");
  const dialog = page.getByRole("dialog", {name:"Personal note"});
  const editor = dialog.getByLabel("Live Markdown note");
  const source = "<details><summary>Disclosure summary</summary><strong>Edition detail</strong></details>";
  await editor.fill(source + "\n\nEnd");
  await editor.press("ControlOrMeta+End");
  for (const root of [editor, dialog.getByLabel("Note preview")]) {
    if (root !== editor) await dialog.getByLabel("Save note").click();
    const summary = root.locator("summary");
    const detail = root.locator("details strong");
    await expect(detail).toBeHidden();
    await summary.click({position:{x:3,y:10}});
    await expect(detail).toBeVisible();
    await expect(detail).toHaveText("Edition detail");
    await summary.click();
    await expect(detail).toBeHidden();
    if (root === editor) {
      await summary.click();
      await detail.click();
      await expect(editor.locator(".cm-line").filter({hasText:"<details>"})).toHaveText(source);
    }
  }
});

for (const width of [390, 1280]) test("gutter centers on the first visual row and the empty quote at " + width, async ({page}) => {
  await page.setViewportSize({width, height:900});
  await page.goto("/notebook?title=Gutter");
  const editor = page.getByLabel("Live Markdown note");
  const source = "\n".repeat(30) + [
    "-# Secondary text in English والعربية.", "", "Wrapped text ".repeat(30), "",
    "> Quoted paragraph.", "> Second quoted line.", ">", "> # Large quoted words",
    "> > ### Nested quoted words", "> > Smaller quotation with **bold**.", ">", "> - Quoted bullet",
  ].join("\n");
  // Insert the exact source through CodeMirror, preserving all leading blank lines.
  await editor.focus();
  await editor.evaluate((root, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    root.dispatchEvent(new ClipboardEvent("paste", {clipboardData, bubbles:true, cancelable:true}));
  }, source);
  await editor.press("ControlOrMeta+End");
  await page.getByLabel("Title", {exact:true}).focus();
  await page.evaluate(() => document.fonts.ready);
  // Focusing the title can scroll the last gutter cell out of the virtualized viewport.
  await page.locator(".notebook-note-paper").evaluate(el => { el.scrollTop = el.scrollHeight; });
  const errors = () => editor.evaluate(root => {
    const labels = [...root.closest(".cm-editor")!.querySelectorAll<HTMLElement>(".cm-lineNumbers .cm-gutterElement")];
    const quote = [...root.querySelectorAll(".cm-line")].find(line => line.textContent === "Quoted paragraph.");
    if (!quote) return Infinity;
    const lines = [...root.children];
    const range = document.createRange();
    return Math.max(...[31, 33, 35, 38, 39, 40, 41, 42].map(n => {
      const cell = labels.find(el => el.textContent === String(n));
      const line = lines[lines.indexOf(quote) + n - 35];
      if (!cell || !line) return Infinity;
      const text = document.createTreeWalker(line, NodeFilter.SHOW_TEXT).nextNode();
      let rect = line.getBoundingClientRect();
      if (text) {
        range.setStart(text, 0);
        range.setEnd(text, 1);
        rect = range.getBoundingClientRect();
      }
      range.selectNodeContents(cell);
      const number = range.getBoundingClientRect();
      return Math.abs((number.top + number.bottom - rect.top - rect.bottom) / 2);
    }));
  });
  await expect.poll(errors).toBeLessThan(1.5);
  const label = page.locator(".cm-lineNumbers .cm-gutterElement").filter({hasText:/^41$/});
  await label.click();
  await expect(editor.locator(".cm-line").filter({hasText:/^>$/})).toHaveCount(1);
  await expect.poll(errors).toBeLessThan(1.5);
});

test("backlinks point to distinct referring notes and exclude self-links and literal examples", async ({page}) => {
  const editor = page.getByLabel("Live Markdown note");
  for (const [title, body] of [
    ["Target", "[[Target]] and [[Target|Self]]."],
    ["Reading list", "[[TARGET|The source]] and [[Target]]."],
    ["Sources", "[A note](/notebook?note=Target)"],
    ["Examples", "See `[[Target]]`.\n\n~~~md\n[[Target]]\n~~~\n\n[[Other|Target]]"],
  ]) {
    await page.goto("/notebook?title=" + encodeURIComponent(title));
    await editor.fill(body);
    await page.getByLabel("Save note", {exact:true}).click();
    await expect(page.getByLabel("Note preview")).toBeVisible();
  }
  await page.goto("/notebook?title=Target");
  const back = page.getByRole("navigation", {name:"Backlinks"});
  await expect(back.getByRole("button")).toHaveText(["Reading list", "Sources"]);
  await back.getByRole("button", {name:"Reading list"}).click();
  await expect(page.getByLabel("Title", {exact:true})).toHaveValue("Reading list");
  await editor.fill("Source removed.");
  await page.getByLabel("Save note", {exact:true}).click();
  await expect(page.getByLabel("Note preview")).toBeVisible();
  await page.goto("/notebook?title=Target");
  await expect(back.getByRole("button")).toHaveText(["Sources"]);
});

test("nested numbers and bullets align without changing Markdown", async ({page}) => {
  await page.goto("/notebook?title=Mixed%20lists");
  const editor = page.getByLabel("Live Markdown note");
  const source = "- Parent\n  1. First\n  2. Second\n- Other\n  - Child\n\nTail";
  await editor.fill(source);
  await editor.press("ControlOrMeta+End");
  const lines = editor.locator(".cm-line");
  await expect(lines.nth(4).locator(".notebook-live-bullet")).toHaveText("◦");
  const offsets = await lines.evaluateAll(rows => rows.slice(0,5).map(row => {
    const node = row.lastChild!;
    const range = document.createRange();
    range.setStart(node, node.textContent!.search(/[A-Z]/));
    range.collapse(true);
    return range.getBoundingClientRect().left;
  }));
  expect(offsets[1] - offsets[0]).toBeGreaterThan(16);
  expect(Math.abs(offsets[1] - offsets[4])).toBeLessThan(3);
  expect(offsets[0]).toEqual(offsets[3]);
  await lines.nth(1).click();
  expect(await copySource(editor)).toBe(source);
});

test("Markdown uses Midnight headings and bold emphasis in edit and preview", async ({page}) => {
  await page.goto("/notebook?title=Weights");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("## Historical **accounts**\n\n- **Performed hijrah** to Madinah\n\nTail");
  await editor.press("ControlOrMeta+End");
  for (const surface of [editor, page.getByLabel("Note preview", {exact:true})]) {
    if (surface !== editor) await page.getByLabel("Save note", {exact:true}).click();
    const heading = surface.locator("h1,h2,h3,h4,h5,h6").first();
    await expect(heading).toHaveCSS("color", "rgb(67, 88, 118)");
    await expect(heading).toHaveCSS("text-decoration-line", "none");
    await expect(heading).toHaveCSS("font-weight", "730");
    await expect(heading.locator("strong")).toHaveCSS("font-weight", "730");
    await expect(surface.locator("strong").filter({hasText:"Performed hijrah"})).toHaveCSS("font-weight", "700");
  }
});

for (const path of ["/notebook", "/notebook/app"]) {
  test("list markers and wrapped text align at each level on " + path, async ({page}) => {
    await page.setViewportSize({width:390,height:930});
    await page.goto(path + "?title=List%20alignment");
    const editor = page.getByLabel("Live Markdown note");
    const body = "Read the full passage and write a short summary in your own words.";
    const source = ["- ", "  - ", "    - ", "", "1. ", "   1. ", "   1. ", "1. "]
      .map(prefix => prefix && prefix + body).join("\n") + "\n\nEnd";
    await editor.fill(source);
    await editor.press("ControlOrMeta+End");
    await expect(editor.locator(".notebook-live-number")).toHaveText(["1.","1.","2.","2."]);
    await page.evaluate(() => document.fonts.ready);
    const positions = await editor.locator(".notebook-list-line").evaluateAll(lines => lines.map(line => {
      const range = document.createRange();
      range.selectNodeContents(line.lastChild!);
      return [...range.getClientRects()].filter(rect => rect.width).map(rect => rect.left);
    }));
    expect(positions).toHaveLength(7);
    for (const row of positions) {
      expect(row.length).toBeGreaterThan(1);
      expect(Math.max(...row) - Math.min(...row)).toBeLessThan(1);
    }
    expect(positions[1][0]).toBeGreaterThan(positions[0][0] + 15);
    expect(positions[2][0]).toBeGreaterThan(positions[1][0] + 15);
    expect(positions[3][0]).toBeCloseTo(positions[0][0]);
    expect(positions[4][0]).toBeCloseTo(positions[1][0]);
    expect(await copySource(editor)).toBe(source);
  });
}

for (const path of ["/notebook", "/notebook/app"]) {
  test("hashtags inside lists agree with the saved preview on " + path, async ({page}) => {
    await page.goto(path + "?title=List%20tags");
    const editor = page.getByLabel("Live Markdown note");
    const source = [
      "- Read #reading", "  Continuing #study", "  - **Book** #book", "  - [x] Done #done", "",
      "1. Review #review", "   1. Source #source", "", "> - Quote #quote", "",
      "- Opinion #1, `#code` and [#label](/notebook)", "", "End",
    ].join("\n");
    await editor.fill(source);
    await editor.press("ControlOrMeta+End");
    const tags = ["#reading","#study","#book","#done","#review","#source","#quote"];
    await expect(editor.locator("a[data-notebook-tag]")).toHaveText(tags);
    await page.getByRole("button",{name:"Save note",exact:true}).click();
    await expect(page.getByLabel("Note preview").locator("a[data-notebook-tag]")).toHaveText(tags);
  });
}

test("only the link containing the caret stays editable", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Links");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("See [Notes](/notebook) and [[bukhari:1|Hadith]] plus quran:2:255.\n\n| Study |\n|---|\n| [Reading](/reading) |\n\nEnd");
  await editor.press("ControlOrMeta+Home");
  for (let i = 0; i < 6; i++) await editor.press("ArrowRight");
  const source = editor.locator("span.notebook-live-link");
  await expect(source).toHaveText("[Notes](/notebook)");
  await page.evaluate(() => {
    window.open = url => {
      document.body.dataset.opened = String(url);
      return null;
    };
  });
  await source.click();
  const body = page.locator("body");
  await expect(body).not.toHaveAttribute("data-opened", /./);
  for (const path of ["/bukhari:1", "/quran:2:255", "/reading", "/notebook"]) {
    if (path === "/notebook") await editor.press("ControlOrMeta+Home");
    await editor.locator(`a[href="${path}"]`).click();
    await expect(body).toHaveAttribute("data-opened", new URL(path, page.url()).href);
  }
});
