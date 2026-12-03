import { test, expect } from "@playwright/test";

for (const width of [390, 1280]) {
  test(
    "note lines, disclosure column and bilingual typography at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.addInitScript(() =>
        sessionStorage.setItem("sunnah-seen", "1"),
      );
      await page.goto("/notebook?title=Typography");
      const dialog = page.getByRole("dialog", { name: "Personal note" });
      await dialog.getByLabel("Switch to Markdown editing").click();
      const source = dialog.locator("#notebook-editor");
      await source.fill(
        "# Heading\n\nFirst line\nSecond line\n\n*Prophetic words* with _ordinary emphasis_.\n\n> إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ\n\n" +
          "A longer line with multiple words. ".repeat(9) + " ۝٢٥٥",
      );
      const numbers = dialog.locator(".notebook-line-numbers span");
      await expect(numbers).toHaveCount(10);
      await dialog.getByRole("button", { name: "Preview note" }).click();
      for (const mode of ["normal", "full"]) {
        if (mode === "full") await dialog.getByLabel("Expand note").click();
        const body = dialog.getByLabel("Note preview");
        const marker = body.locator(".quran-ayah-end-marker");
        await expect(marker).toHaveText("۝٢٥٥");
        await expect(marker).toHaveCSS("font-family", "Hafs, serif");
        const speech = body.locator(".source-prophetic-speech"),
          italic = body.locator(".source-italic");
        await expect(speech).toHaveCSS("font-style", "normal");
        await expect(speech).toHaveCSS("color", "rgb(27, 123, 0)");
        await expect(italic).toHaveCSS("font-style", "italic");
        const size = await body
          .locator(".notebook-arabic")
          .first()
          .evaluate(
            (el) =>
              parseFloat(getComputedStyle(el).fontSize) /
              parseFloat(getComputedStyle(el.parentElement!).fontSize),
          );
        expect(size).toBeGreaterThanOrEqual(1.4);
        const paragraph = body.locator("p").first();
        const heading = body.getByRole("heading",{name:/Heading/}).first();
        const positions = await heading.evaluate((h) => {
          const range = document.createRange();
          range.selectNodeContents(h.lastChild!);
          return {
            text: range.getBoundingClientRect().left,
            chevron: h.querySelector("button")!.getBoundingClientRect().right,
          };
        });
        expect(
          Math.abs(positions.text - (await paragraph.boundingBox())!.x),
        ).toBeLessThan(1);
        expect(positions.chevron).toBeLessThanOrEqual(positions.text + 1);
        await expect(numbers).toHaveCount(6);
        await expect(body.locator("blockquote")).toHaveCSS("border-inline-start-width","3px");
        const leftEdges = await numbers.evaluateAll((nodes) =>
          nodes.map((n) => n.getBoundingClientRect().left),
        );
        expect(new Set(leftEdges).size).toBe(1);
        await body.getByLabel("Collapse Heading").click();
        await expect(numbers).toHaveCount(1);
        await body.getByLabel("Expand Heading").click();
      }
    },
  );
}

test("in-flight autosave advances the next edit and duplicate titles stay editable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "fixture", token: "fixture" }),
    );
  });
  await page.route("**/api/v1/login/session", (r) =>
    r.fulfill({ json: { user: { uid: "fixture" } } }),
  );
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let saved = {
    source_key: "general:fixture",
    source_title: "General note",
    source_url: "/notebook",
    title: "Original",
    markdown: "Body",
    tags: [],
    version: "9",
    revision: "r9",
  };
  const requests: string[] = [];
  await page.route("**/api/v1/study/notes**", async (r) => {
    if (r.request().method() !== "PUT")
      return r.fulfill({
        json: new URL(r.request().url()).searchParams.has("source")
          ? { note: saved }
          : { notes: [], hasMore: false },
      });
    const next = r.request().postDataJSON();
    requests.push(next.revision);
    if (requests.length === 1) await held;
    if (next.title === "Duplicate")
      return r.fulfill({
        status: 409,
        json: {
          error:
            "You already have a note with this title. Choose a different title.",
        },
      });
    if (next.revision !== saved.revision)
      return r.fulfill({
        status: 409,
        json: { error: "This note changed elsewhere." },
      });
    const version = String(Number(saved.version) + 1);
    saved = { ...next, version, revision: "r" + version };
    return r.fulfill({ json: { note: saved } });
  });
  await page.goto("/notebook?note_source=general%3Afixture");
  const d = page.getByRole("dialog", { name: "Personal note" });
  await d.getByLabel("Edit Markdown", { exact: true }).click();
  const title = d.getByRole("textbox", { name: "Title", exact: true });
  await title.fill("First");
  await expect.poll(() => requests.length).toBe(1);
  await title.fill("Second");
  release();
  await expect.poll(() => saved.title).toBe("Second");
  expect(requests).toEqual(["r9", "r10"]);
  await title.fill("Duplicate");
  await expect(
    d.getByText(/already have a note with this title/),
  ).toBeVisible();
  await expect(d.getByText(/This note changed elsewhere/)).toHaveCount(0);
  await title.fill("Corrected");
  await expect.poll(() => saved.title).toBe("Corrected");
});

for (const width of [390, 1280]) {
  test("clicking scrolled preview preserves the caret at " + width, async ({page}) => {
    await page.setViewportSize({width, height:850});
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.goto("/notebook?title=Caret");
    const dialog = page.getByRole("dialog", {name:"Personal note"});
    const markdown = Array.from({length:90}, (_, i) => "Paragraph " + i + " has the same ending.").join("\n\n");
    await dialog.getByLabel("Switch to Markdown editing").click();
    const source = dialog.locator("#notebook-editor");
    await source.fill("# A heading which wraps in the outline of this note\n\n" + markdown);
    await dialog.getByLabel("Preview note").click();
    for (const i of [40, 60]) {
      if (i === 60) await dialog.getByLabel("Expand note").click();
      const paragraph = dialog.getByLabel("Note preview").getByText("Paragraph " + i + " has the same ending.", {exact:true});
      const point = await paragraph.evaluate(el => {
        el.scrollIntoView({block:"center"});
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        range.setStart(walker.nextNode()!, 5);
        range.collapse(true);
        const rect = range.getBoundingClientRect();
        return {x:rect.x, y:rect.top + rect.height/2, top:rect.top};
      });
      await page.mouse.click(point.x,point.y);
      const rich = dialog.locator(".community-rich-input");
      await expect(rich).toBeFocused();
      await expect.poll(async () => {
        const rect = await rich.evaluate(() => window.getSelection()!.getRangeAt(0).getBoundingClientRect().toJSON());
        return Math.max(Math.abs(rect.top - point.top), Math.abs(rect.x - point.x));
      }).toBeLessThan(2);
      await page.keyboard.insertText("INSERT");
      await expect(source).toHaveValue(new RegExp("ParagINSERTraph " + i));
      await dialog.getByLabel("Preview note").click();
    }
  });
}

test("a short note stays under the pointer when the formatting toolbar opens", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Short");
  const dialog = page.getByRole("dialog", {name:"Personal note"});
  await dialog.getByLabel("Switch to Markdown editing").click();
  await dialog.locator("#notebook-editor").fill("A single sentence.");
  await dialog.getByLabel("Preview note").click();
  const point = await dialog.getByLabel("Note preview").getByText("A single sentence.").evaluate(el => {
    const range = document.createRange();
    range.setStart(el.firstChild!, 5);
    range.collapse(true);
    return range.getBoundingClientRect().toJSON();
  });
  await page.mouse.click(point.x, point.top + point.height / 2);
  const rich = dialog.locator(".community-rich-input");
  await expect(rich).toBeFocused();
  const caret = await rich.evaluate(() => window.getSelection()!.getRangeAt(0).getBoundingClientRect().toJSON());
  expect(Math.abs(caret.top - point.top)).toBeLessThan(2);
  expect(Math.abs(caret.x - point.x)).toBeLessThan(2);
});

test("notebook outages and server lock timeouts leave the draft ready to retry", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture", token:"fixture"}));
  });
  await page.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"fixture"}}}));
  const note = {source_key:"general:outage", source_title:"General note", source_url:"/notebook", title:"Original", markdown:"Body", tags:[], version:1};
  let failure = "lock";
  await page.route("**/api/v1/study/notes**", async r => {
    if (r.request().method() !== "PUT")
      return r.fulfill({json:new URL(r.request().url()).searchParams.has("source") ? {note} : {notes:[]}});
    if (failure === "lock") return r.fulfill({status:409, json:{error:"Another notebook operation is in progress. Please retry."}});
    if (failure === "proxy") return r.fulfill({status:502, contentType:"text/html", body:"<h1>Bad Gateway</h1>"});
    if (failure === "unreachable") return r.abort("connectionrefused");
    return r.fulfill({json:{note:{...r.request().postDataJSON(), version:2}}});
  });
  await page.goto("/notebook?note_source=general%3Aoutage");
  const d = page.getByRole("dialog", {name:"Personal note"});
  await d.getByLabel("Edit Markdown", {exact:true}).click();
  await d.getByLabel("Title", {exact:true}).fill("Retained draft");
  const status = d.locator("footer [role=status]");
  await expect(status).toContainText("Saved on this device. The notebook server didn’t respond in time.");
  for (const [cause, message] of [["proxy", "temporarily unavailable"], ["unreachable", "Couldn’t reach the notebook server"]]) {
    failure = cause;
    await d.getByLabel("Save note").click();
    await expect(status).toContainText(message);
    await expect(d.getByRole("button", {name:"Keep both versions"})).toHaveCount(0);
  }
  failure = "";
  await d.getByLabel("Save note").click();
  await expect(status).toHaveText("Synced to your notebook.");
  await expect(d.getByRole("heading", {name:"Retained draft"})).toBeVisible();
});

test("the notebook list explains a service outage and Retry reloads it", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture", token:"fixture"}));
  });
  await page.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"fixture"}}}));
  let available = false;
  await page.route("**/api/v1/notebook?**", r => available
    ? r.fulfill({json:{notes:[], hasMore:false}})
    : r.fulfill({status:503, json:{error:"Service unavailable"}}));
  await page.goto("/notebook");
  const message = page.getByText("The notebook server is temporarily unavailable. Try again in a moment.", {exact:true});
  await expect(message).toBeVisible();
  available = true;
  await page.getByRole("button", {name:"Retry", exact:true}).click();
  await expect(message).toHaveCount(0);
  await expect(page.getByRole("button", {name:"Retry", exact:true})).toHaveCount(0);
});

for (const width of [390,1280]) {
  test("Arabic headings and footnotes keep their reading style when editing at " + width, async ({page}) => {
    await page.setViewportSize({width,height:850});
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
    await page.goto("/notebook?title=Typography");
    const d = page.getByRole("dialog",{name:"Personal note"});
    await d.getByLabel("Switch to Markdown editing").click();
    const markdown = "# عنوان أول\n\n## عنوان ثان\n\nThe first[^example], [[Related note]], and another[^second].\n\n[^example]: A bilingual definition بالعربية.\n\n[^second]: Second definition.";
    await d.locator("#notebook-editor").fill(markdown);
    await d.getByLabel("Switch to formatted editing").click();
    for (const mode of ["normal","full"]) {
      if (mode === "full") {
        await d.getByLabel("Expand note").click();
        await d.getByLabel("Edit Markdown",{exact:true}).click();
      }
      const styles: string[][][] = [];
      for (const surface of [".community-rich-input",".notebook-note-preview"]) {
        if (surface.includes("preview")) await d.getByLabel("Preview note").click();
        const body = d.locator(surface);
        styles.push(await body.locator(":is(h1,h2,h3) .notebook-arabic").evaluateAll(nodes=>nodes.map(node=>{
          const css = getComputedStyle(node);
          return [css.fontSize, css.lineHeight, css.fontFamily, css.color, css.fontWeight, getComputedStyle(node.parentElement!).textDecorationLine];
        })));
        const marker = body.locator(".footnote-ref a,[data-footnote-ref]").first();
        await expect(marker).toHaveText("[1]");
        await marker.hover();
        await expect(d.getByRole("tooltip")).toContainText("A bilingual definition");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("tooltip")).toHaveCount(0);
        const last = body.locator(".footnote-ref a,[data-footnote-ref]").last();
        await last.focus();
        await expect(d.getByRole("tooltip")).toContainText("Second definition.");
        await page.keyboard.press("Escape");
      }
      expect(styles[0]).toHaveLength(2);
      expect(styles[0]).toEqual(styles[1]);
    }
  });
}

test("clicking outside returns both editors to preview and retains the draft", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.goto("/notebook?title=Clickaway");
  const d = page.getByRole("dialog",{name:"Personal note"});
  for (const mode of ["normal","full"]) {
    if (mode === "full") {
      await d.getByLabel("Expand note").click();
      await d.getByLabel("Edit Markdown",{exact:true}).click();
    }
    await d.getByLabel("Switch to Markdown editing").click();
    await d.locator("#notebook-editor").fill("Draft in " + mode + " mode");
    await d.getByLabel("Title",{exact:true}).click();
    await expect(d.locator("#notebook-editor")).toBeVisible();
    if (mode === "normal") await page.mouse.click(1,1); // Modal backdrop.
    else await d.locator(".notebook-note-paper").click({position:{x:4,y:4}});
    const preview = d.getByLabel("Note preview");
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("Draft in " + mode + " mode");
    await preview.getByText("Draft in " + mode + " mode",{exact:true}).click();
    const rich = d.locator(".community-rich-input");
    await expect(rich).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.insertText(" updated");
    await d.getByLabel("Markdown help",{exact:true}).click();
    await d.getByLabel("Close Markdown help").click();
    await expect(rich).toBeVisible();
    await d.locator(".notebook-note-footer [role=status]").click();
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("Draft in " + mode + " mode updated");
  }
});

test("formatting a note body preserves its frontmatter across editor mounts", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Formatting");
  const dialog = page.getByRole("dialog", { name: "Personal note" });
  await dialog.getByLabel("Show frontmatter").click();
  const frontmatter = dialog.getByRole("textbox", { name: "Frontmatter" });
  await frontmatter.fill("language: ar");
  await dialog.getByLabel("Switch to Markdown editing").click();
  const source = dialog.locator("#notebook-editor");
  await source.fill("بالعربية");
  await source.evaluate((input: HTMLTextAreaElement) => input.select());
  await dialog.getByRole("button", { name: "Bold", exact: true }).click();
  await expect(source).toHaveValue("**بالعربية**");
  await dialog.getByLabel("Preview note").click();
  await expect(dialog.getByLabel("Note preview").locator("strong")).toHaveText("بالعربية");
  await dialog.getByLabel("Edit Markdown", { exact: true }).click();
  await expect(dialog.locator(".community-rich-input strong")).toHaveText("بالعربية");
  await expect(frontmatter).toHaveValue("language: ar");
});

for (const width of [390, 1280]) {
  test("parallel headings stay aligned while editing both languages at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.goto("/notebook?title=Parallel");
    const dialog = page.getByRole("dialog", { name: "Personal note" });
    const english = "1 The Genuinely Excused";
    const arabic = "أَهْلُ الْأَعْذَارِ";
    const markdown = "## " + english + " || " + arabic;
    const source = dialog.locator("#notebook-editor");
    await dialog.getByLabel("Switch to Markdown editing").click();
    await source.fill(markdown);
    await dialog.getByLabel("Preview note").click();

    async function checkRow(surface: string) {
      const row = dialog.locator(surface + " .notebook-parallel");
      const headings = row.locator(":scope > div > h2");
      await expect(headings).toHaveCount(2);
      const [left, right] = await headings.evaluateAll(nodes => nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { x: rect.x, y: rect.y };
      }));
      expect(right.x).toBeGreaterThan(left.x);
      expect(Math.abs(right.y - left.y)).toBeLessThan(2);
      const script = headings.last().locator(".notebook-arabic");
      await expect(script).toContainText(arabic);
      await expect(headings.last()).toHaveCSS("direction", "rtl");
      return headings;
    }

    await checkRow(".notebook-note-preview");
    await dialog.getByLabel("Edit Markdown", { exact: true }).click();
    const headings = await checkRow(".community-rich-input");
    for (const [index, suffix] of [" today", " هنا"].entries()) {
      await headings.nth(index).evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(range);
      });
      await page.keyboard.insertText(suffix);
    }
    await expect(source).toHaveValue("## " + english + " today || " + arabic + " هنا");
    await dialog.getByLabel("Preview note").click();
    await checkRow(".notebook-note-preview");
    await dialog.getByLabel("Edit Markdown", { exact: true }).click();
    await checkRow(".community-rich-input");
  });
}

for (const width of [390, 1280]) {
  test("the heading rail follows the note in both directions at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 750 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.goto("/notebook?title=Outline");
    const dialog = page.getByRole("dialog", { name: "Personal note" });
    await dialog.getByLabel("Switch to Markdown editing").click();
    const markdown = Array.from({ length: 70 }, (_, i) => "## Section " + i + "\n\nBody text.").join("\n\n");
    await dialog.locator("#notebook-editor").fill(markdown);
    await dialog.getByLabel("Preview note").click();
    await dialog.getByLabel("Expand note").click();
    const rail = dialog.locator(".notebook-heading-rail");
    for (const surface of [".notebook-note-preview", ".community-rich-input"]) {
      if (surface === ".community-rich-input")
        await dialog.getByLabel("Edit Markdown", { exact: true }).click();
      for (const i of [60, 3]) {
        const position = await dialog.locator(surface + " h2").nth(i).evaluate(heading => {
          const paper = heading.closest(".notebook-note-paper")!;
          paper.scrollTop += heading.getBoundingClientRect().top - paper.getBoundingClientRect().top - 10;
          return paper.scrollTop;
        });
        const current = rail.locator('[aria-current="location"]');
        await expect(current).toHaveText("H2 Section " + i);
        await expect.poll(() => current.evaluate(item => {
          const bounds = item.closest("aside")!.getBoundingClientRect();
          const rect = item.getBoundingClientRect();
          return rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
        })).toBe(true);
        expect(await dialog.locator(".notebook-note-paper").evaluate(p => p.scrollTop)).toBe(position);
      }
    }
  });
}
