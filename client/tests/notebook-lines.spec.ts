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
      const source = dialog.getByLabel("Live Markdown note");
      await source.fill(
        "# Heading\n\nFirst line\nSecond line\n\n*Prophetic words* with _ordinary emphasis_.\n\n> إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ\n\n" +
          "A longer line with multiple words. ".repeat(9) + " ۝٢٥٥",
      );
      const numbers = dialog.locator(".notebook-line-numbers span");
      await expect(dialog.locator(".cm-lineNumbers .cm-gutterElement:visible")).toHaveCount(10);
      await dialog.getByRole("button", { name: "Save note" }).click();
      for (const mode of ["normal", "full"]) {
        if (mode === "full") await dialog.getByLabel("Expand note").click();
        const body = dialog.getByLabel("Note preview");
        const marker = body.locator(".quran-ayah-end-marker");
        await expect(marker).toHaveText("۝٢٥٥");
        await expect(marker).toHaveCSS("font-family", "Hafs, serif");
        const speech = body.locator(".source-prophetic-speech"),
          italic = body.locator(".source-italic");
        await expect(speech).toHaveCSS("font-style", "italic");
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
    const source = dialog.getByLabel("Live Markdown note");
    await source.fill("# A heading which wraps in the outline of this note\n\n" + markdown);
    await dialog.getByLabel("Save note").click();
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
      const rich = dialog.locator(".cm-content");
      await expect(rich).toBeFocused();
      await expect(rich.locator(".cm-line").filter({hasText:"Paragraph " + i + " has the same ending."})).toBeInViewport();
      await page.keyboard.insertText("INSERT");
      await expect(source).toContainText(new RegExp("ParagINSERTraph " + i));
      await dialog.getByLabel("Save note").click();
    }
  });
}

test("a short note stays under the pointer when the formatting toolbar opens", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Short");
  const dialog = page.getByRole("dialog", {name:"Personal note"});
  await dialog.getByLabel("Live Markdown note").fill("A single sentence.");
  await dialog.getByLabel("Save note").click();
  const point = await dialog.getByLabel("Note preview").getByText("A single sentence.").evaluate(el => {
    const range = document.createRange();
    range.setStart(el.firstChild!, 5);
    range.collapse(true);
    return range.getBoundingClientRect().toJSON();
  });
  await page.mouse.click(point.x, point.top + point.height / 2);
  const rich = dialog.locator(".cm-content");
  await expect(rich).toBeFocused();
  await page.keyboard.insertText("INSERT");
  await expect(rich).toContainText("A sinINSERTgle sentence.");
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
  await d.getByLabel("Title", {exact:true}).fill("Retained draft");
  const status = d.locator(".notebook-save-status");
  await expect(status).toContainText("Saved on this device. Retrying sync in");
  for (const cause of ["proxy", "unreachable"]) {
    failure = cause;
    const request = page.waitForRequest(r => r.method() === "PUT" && r.url().endsWith("/study/notes"));
    await d.getByRole("button",{name:"Sync now"}).click();
    await request;
    await expect(status).toContainText("Retrying sync in");
    await expect(status).not.toContainText("unavailable");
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
  await page.route("**/api/v1/notebook/cards", r => available
    ? r.fulfill({json:{notes:[], keys:[]}})
    : r.fulfill({status:503, json:{error:"Service unavailable"}}));
  await page.goto("/notebook");
  const message = page.getByText("This notebook request didn’t complete. Try again in a moment.", {exact:true});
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
    const markdown = "# عنوان أول\n\n## عنوان ثان\n\nThe first[^example], [[Related note]], and another[^second].\n\n[^example]: A bilingual definition بالعربية.\n\n[^second]: Second definition.";
    await d.getByLabel("Live Markdown note").fill(markdown);
    for (const mode of ["normal","full"]) {
      if (mode === "full") {
        await d.getByLabel("Expand note").click();
        await d.getByLabel("Note preview", {exact:true}).press("Enter");
      }
      const styles: string[][][] = [];
      for (const surface of [".cm-content",".notebook-note-preview"]) {
        if (surface.includes("preview")) await d.getByLabel("Save note").click();
        const body = d.locator(surface);
        await expect(body.locator("h1,h2,h3")).toHaveCount(2);
        styles.push(await body.locator("h1,h2,h3").evaluateAll(headings => headings.map(heading => {
          // The active line may split an Arabic run around a visible space.
          const runs = Array.from(heading.querySelectorAll(".notebook-arabic"))
            .filter(run => run.textContent?.trim());
          const typography = runs.map(run => {
            const css = getComputedStyle(run);
            return [css.fontSize, css.lineHeight, css.fontFamily, css.color, css.fontWeight].join("|");
          });
          return [...new Set(typography), getComputedStyle(heading).textDecorationLine];
        })));
        const marker = body.locator(".footnote-ref a,[data-footnote-ref]").first();
        await expect(marker).toHaveText("[example]");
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

test("switching between editing and preview retains the draft", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.goto("/notebook?title=Clickaway");
  const d = page.getByRole("dialog",{name:"Personal note"});
  for (const mode of ["normal","full"]) {
    if (mode === "full") {
      await d.getByLabel("Expand note").click();
      await d.getByLabel("Note preview", {exact:true}).press("Enter");
    }
    await d.getByLabel("Live Markdown note").fill("Draft in " + mode + " mode");
    await d.getByLabel("Title",{exact:true}).click();
    await expect(d.getByLabel("Live Markdown note")).toBeVisible();
    await d.getByLabel("Save note").click();
    const preview = d.getByLabel("Note preview");
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("Draft in " + mode + " mode");
    await preview.getByText("Draft in " + mode + " mode",{exact:true}).click();
    const rich = d.locator(".cm-content");
    await expect(rich).toBeFocused();
    await page.keyboard.press("End");
    await page.keyboard.insertText(" updated");
    await expect(d.getByRole("link",{name:"Markdown help",exact:true})).toHaveAttribute("href","/help/markdown");
    await expect(rich).toBeVisible();
    await d.getByLabel("Save note").click();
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
  const source = dialog.getByLabel("Live Markdown note");
  await source.fill("بالعربية");
  await source.press("ControlOrMeta+a");
  await dialog.getByRole("button", { name: "Bold", exact: true }).click();
  await expect(source).toContainText("بالعربية");
  await dialog.getByLabel("Save note").click();
  await expect(dialog.getByLabel("Note preview").locator("strong")).toHaveText("بالعربية");
  await dialog.getByLabel("Note preview", {exact:true}).press("Enter");
  await dialog.getByLabel("Title", {exact:true}).focus();
  await expect(dialog.locator(".cm-content strong")).toHaveText("بالعربية");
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
    const source = dialog.getByLabel("Live Markdown note");
    await source.fill(markdown);
    await dialog.getByLabel("Save note").click();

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
    await dialog.getByLabel("Note preview", {exact:true}).press("Enter");
    await dialog.getByLabel("Title", {exact:true}).focus();
    const headings = await checkRow(".cm-content");
    await headings.last().click();
    await source.press("ControlOrMeta+End");
    await page.keyboard.insertText(" هنا");
    await source.press("Home");
    await source.press("ArrowRight");
    await expect(source).toContainText(arabic + " هنا");
    await dialog.getByLabel("Save note").click();
    await checkRow(".notebook-note-preview");
    await dialog.getByLabel("Note preview", {exact:true}).press("Enter");
    await dialog.getByLabel("Title", {exact:true}).focus();
    await checkRow(".cm-content");
  });
}

for (const width of [390, 1280]) {
  test("the heading rail follows the note in both directions at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 750 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.goto("/notebook?title=Outline");
    const dialog = page.getByRole("dialog", { name: "Personal note" });
    const markdown = Array.from({ length: 70 }, (_, i) => "## Section " + i + "\n\nBody text.").join("\n\n");
    await dialog.getByLabel("Live Markdown note").fill(markdown);
    await dialog.getByLabel("Save note").click();
    await dialog.getByLabel("Expand note").click();
    const rail = dialog.locator(".notebook-heading-rail");
    for (const surface of [".notebook-note-preview", ".cm-content"]) {
      if (surface === ".cm-content")
        await dialog.getByLabel("Note preview", {exact:true}).press("Enter");
      const trigger = dialog.getByRole("button", {name:"On this note", exact:true});
      if (width < 768) await trigger.click();
      const entries = rail.locator(".notebook-rail-item");
      await expect(entries).toHaveCount(70);
      const first = await entries.first().elementHandle();
      await entries.nth(45).click();
      if (width < 768) await expect(rail).toBeHidden();
      await expect(rail.locator('[aria-current="location"]')).toHaveText("H2 Section 45");
      for (const i of [60, 3]) {
        if (surface === ".cm-content") {
          await dialog.locator(".notebook-note-paper").evaluate(async (el, index) => {
            for (let top = 0; top < el.scrollHeight; top += el.clientHeight / 2) {
              el.scrollTop = top;
              await new Promise(requestAnimationFrame);
              await new Promise(requestAnimationFrame);
              if ([...el.querySelectorAll(".cm-content h2")].some(h => h.textContent === "Section " + index)) break;
            }
          }, i);
        }
        const position = await dialog.locator(surface + " h2").filter({hasText:new RegExp("^Section " + i + "$")}).evaluate(heading => {
          const paper = heading.closest(".notebook-note-paper")!;
          paper.scrollTop += heading.getBoundingClientRect().top - paper.getBoundingClientRect().top - 10;
          return paper.scrollTop;
        });
        const current = rail.locator('[aria-current="location"]');
        await expect(current).toHaveText("H2 Section " + i);
        if (width < 768) await trigger.click();
        await expect.poll(() => current.evaluate(item => {
          const bounds = item.closest("aside")!.getBoundingClientRect();
          const rect = item.getBoundingClientRect();
          return rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
        })).toBe(true);
        await expect(entries).toHaveCount(70);
        if (width < 768) await page.keyboard.press("Escape");
        expect(await first!.evaluate(node => node.isConnected)).toBe(true);
        expect(await dialog.locator(".notebook-note-paper").evaluate(p => p.scrollTop)).toBe(position);
      }
    }
  });
}

test("notebook reload reuses unchanged cards and reconciles changed and deleted notes", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    localStorage.setItem("islamdb-session", JSON.stringify({uid:"fixture", token:"fixture"}));
  });
  await page.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"fixture"}}}));
  const card = (id: string, version: string, title: string) => ({
    source_key: "general:" + id, title, markdown: title, version, hashtags:["study"],
    driveFileUrl: "https://drive.google.com/file/d/" + id + "/view",
  });
  let cards = [card("a","1","First"), card("b","1","Second"), card("c","1","Third")];
  const downloads: string[][] = [];
  await page.route("**/api/v1/notebook/cards", r => {
    const {versions} = r.request().postDataJSON();
    const notes = cards.filter(n => versions[n.source_key.slice(8)] !== n.version);
    downloads.push(notes.map(n => n.title));
    return r.fulfill({json:{keys:cards.map(n => n.source_key), notes}});
  });
  await page.route("**/api/v1/study/notes**", r => {
    if (r.request().method() === "PUT") {
      const draft = r.request().postDataJSON();
      cards[1] = {...card("b","2",draft.title), markdown:draft.markdown};
      return r.fulfill({json:{note:cards[1]}});
    }
    return r.fulfill({json:{note:cards[1]}});
  });
  await page.goto("/notebook");
  await expect(page.getByRole("button",{name:"Open note: Third"})).toBeVisible();
  await page.reload();
  await expect.poll(() => downloads).toEqual([["First","Second","Third"],[]]);
  await page.getByRole("button",{name:"Open note: Second"}).click();
  await page.getByRole("dialog", {name:"Personal note"}).getByRole("button", {name:"Close", exact:true}).click();
  await page.getByPlaceholder("Search all notes by source or text").fill("Second");
  await expect(page.locator(".notebook-tile")).toHaveCount(1);
  await page.getByPlaceholder("Search all notes by source or text").fill("");
  const unchanged = await page.getByRole("button",{name:"Open note: First"}).elementHandle();
  await page.getByRole("button",{name:"Open note: Second"}).click();
  const dialog = page.getByRole("dialog",{name:"Personal note"});
  await dialog.getByLabel("Title",{exact:true}).fill("Edited here");
  await dialog.getByLabel("Save note").click();
  await expect(dialog.locator(".notebook-save-status")).toContainText("Synced");
  await dialog.getByRole("button",{name:"Close",exact:true}).click();
  await expect(page.getByRole("button",{name:"Open note: Edited here"})).toBeVisible();
  expect(await unchanged!.evaluate(button => button.isConnected)).toBe(true);
  cards = [cards[0], card("b","3","Revised")];
  await page.reload();
  await expect(page.getByRole("button",{name:"Open note: Revised"})).toBeVisible();
  await expect(page.locator(".notebook-tile")).toHaveCount(2);
  expect(downloads).toEqual([["First","Second","Third"],[],["Revised"]]);
});

test("editing follows the first letter on each Markdown line", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Direction");
  const source = page.getByRole("dialog", { name: "Personal note" }).getByLabel("Live Markdown note");
  await source.fill("## الله\n\n> **שלום** English\n\n- [x] العربية English\n\nEnglish العربية\n\n");
  const lines = source.locator(".cm-line");
  await expect(lines.nth(0)).toHaveCSS("direction", "rtl");
  await expect(lines.nth(2)).toHaveCSS("direction", "rtl");
  await expect(lines.nth(4)).toHaveCSS("direction", "rtl");
  await expect(lines.nth(6)).toHaveCSS("direction", "ltr");
  await source.press("ControlOrMeta+End");
  await page.keyboard.insertText("## ");
  await page.keyboard.insertText("الله");
  const active = lines.last();
  await expect(active).toHaveCSS("direction", "rtl");
  const inset = await active.evaluate(line => {
    const range = document.createRange();
    range.selectNodeContents(line);
    return line.getBoundingClientRect().right - range.getBoundingClientRect().right;
  });
  expect(inset).toBeGreaterThanOrEqual(0);
  expect(inset).toBeLessThan(12);
  await source.press("ControlOrMeta+Home");
  await page.keyboard.insertText("English ");
  await expect(lines.first()).toHaveCSS("direction", "ltr");
  await expect(lines.last()).toHaveCSS("direction", "rtl");
  await expect(lines.last()).toHaveCSS("text-align", "right");
});

test("hashtags filter notes independently of heading links", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Reading");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("## Reading list {#reading}\n\n## درس {#درس}\n\n" + "Body\n\n".repeat(30) +
    "#reading [#other](#درس) [Return](#reading)\n\nEnd");
  await editor.press("ControlOrMeta+End");
  const tag = 'a[data-notebook-tag="reading"]';
  await expect(editor.locator(tag)).toHaveCount(1);
  await expect(editor.locator('a[href^="#"]')).toHaveCount(2);
  await editor.getByText("Return", {exact:true}).click({modifiers:["ControlOrMeta"]});
  await expect(editor.locator("#reading")).toBeInViewport();
  await page.getByRole("button", {name:"Save note", exact:true}).click();
  const preview = page.getByLabel("Note preview");
  await expect(preview.locator("[data-notebook-tag]")).toHaveCount(1);
  await preview.getByText("#other", {exact:true}).click();
  await expect(preview.locator("#درس")).toBeInViewport();
  await preview.locator(tag).click();
  await expect(page.locator('.notebook-tag-option[aria-pressed=true]').first()).toContainText("reading");
  await expect(page.getByRole("button", {name:"Open note: Reading", exact:true})).toBeVisible();
});
