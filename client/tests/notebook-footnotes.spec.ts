import { expect, test } from "@playwright/test";
import {
  noteFootnoteChanges,
  applyFootnoteChanges,
} from "../src/features/notebook/note-footnotes";

test("tidy changes only footnote labels and is stable on subsequent sweeps", () => {
  const source = [
    "---",
    "title: '[^keep]'",
    "---",
    "A^[inline] [^٧] [^91] [^٧].",
    "",
    "[^91]: second definition",
    "    continuation",
    "[^٧]: first definition",
    "",
    "Pasted[^91]",
    "",
    "[^91]: pasted definition",
    "",
    "unresolved[^88] and again[^88]; named[^edition] twice[^edition]",
    "",
    "[^99]: orphan",
    "[^edition]: named definition",
    "",
    "`[^sample]` and \\[^escape]",
    "",
    "~~~",
    "[^fence]: code",
    "~~~",
  ].join("\r\n");
  const expected = source
    .replaceAll("[^٧]", "[^٢]")
    .replace(" [^91]", " [^3]")
    .replace("[^91]: second", "[^3]: second")
    .replaceAll("[^91]", "[^4]")
    .replaceAll("[^88]", "[^5]")
    .replace("[^99]", "[^6]");
  expect(applyFootnoteChanges(source, noteFootnoteChanges(source))).toBe(
    expected,
  );
  expect(noteFootnoteChanges(expected)).toEqual([]);
});

for (const action of ["blur", "preview", "save", "close"]) {
  test("pasted footnotes are tidied on " + action, async ({ page }) => {
    await page.addInitScript(() => {

      sessionStorage.setItem("sunnah-seen", "1");
    });
    const title = "Tidy " + action;
    await page.goto("/notebook?title=" + encodeURIComponent(title));
    const editor = page.getByLabel("Live Markdown note");
    const source = "Edition[^edition]. First[^9] second[^4] repeat[^9]\n\n[^4]: B\n[^9]: A\n\n[^edition]: Comparison.";
    const expected = "Edition[^edition]. First[^1] second[^2] repeat[^1]\n\n[^2]: B\n[^1]: A\n\n[^edition]: Comparison.";
    await editor.focus();
    await editor.evaluate((el, text) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", text);
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData,
        }),
      );
    }, source);
    const stored = () =>
      page.evaluate(
        (title) =>
          new Promise<string | undefined>((resolve, reject) => {
            const request = indexedDB.open("islamdb-study");
            request.onsuccess = () => {
              const db = request.result;
              const read = db
                .transaction("notes")
                .objectStore("notes")
                .getAll();
              read.onsuccess = () => {
                db.close();
                resolve(read.result.find((n) => n.title === title)?.markdown);
              };
              read.onerror = () => reject(read.error);
            };
            request.onerror = () => reject(request.error);
          }),
        title,
      );
    await expect.poll(stored).toBe(source);
    if (action === "blur") await page.getByLabel("Hide tags").focus();
    if (action === "preview") await page.getByLabel("Preview note").click();
    if (action === "save") await editor.press("ControlOrMeta+s");
    if (action === "close") await editor.press("Escape");
    await expect.poll(stored).toBe(expected);
    if (action === "close") await expect(editor).toHaveCount(0);
    if (action === "save") await expect(editor).toBeFocused();
  });
}

test("definitions stay at their authored positions in the live editor and collect below the preview", async ({ page }) => {
  await page.addInitScript(() => {

    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Definition%20placement");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("Opening paragraph.\n\nFinal paragraph.");
  await editor.locator(".cm-line").first().click();
  await page.getByLabel("Insert footnote").click();
  await page.keyboard.insertText("Local detail.");
  await expect(editor).toHaveText(/Opening.*Local detail\..*Final paragraph\./s);
  await editor.press("End");
  await page.keyboard.insertText(" More.");
  await expect(editor).toHaveText(/Opening.*Local detail\. More\..*Final paragraph\./s);
  await page.getByLabel("Preview note").click();
  const preview = page.getByLabel("Note preview");
  await expect(preview).toHaveText(/Opening.*Final paragraph\..*Local detail\. More\./s);
  await expect(preview.locator(".footnotes li")).toContainText("Local detail.");
});

test("footnote numbers align beside their first line and wrap with a hanging indent", async ({page}) => {
  await page.setViewportSize({width:390,height:850});
  await page.addInitScript(() => {

    sessionStorage.setItem("sunnah-seen","1");
  });
  await page.goto("/notebook?title=Footnote%20alignment");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("See[^5] and[^١٢].\n\n[^5]: By the state to collect, guard and distribute the zakāh. This sentence continues across several lines.\n\n[^١٢]: حاشية عربية\n\nEnd");
  await editor.press("ControlOrMeta+End");
  for (const [label,rtl] of [["5",false],["١٢",true]] as const) {
    const row = editor.locator('[data-footnote="'+label+'"]');
    const layout = await row.evaluate(el => {
      const caption = el.querySelector(".community-footnote-label")!;
      const paragraph = el.querySelector(".community-footnote-body p")!;
      const range = document.createRange();
      range.selectNodeContents(paragraph);
      const rects = [...range.getClientRects()].filter(r=>r.width);
      range.selectNodeContents(caption);
      const number = range.getBoundingClientRect();
      return {left:number.left,right:number.right,y:(number.top+number.bottom)/2,
        size:getComputedStyle(caption).fontSize, bodySize:getComputedStyle(paragraph).fontSize,
        lines:rects.map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom}))};
    });
    expect(layout.size).toBe(layout.bodySize);
    const first = layout.lines[0];
    expect(layout.y).toBeGreaterThan(first.top);
    expect(layout.y).toBeLessThan(first.bottom);
    if (rtl) expect(layout.left).toBeGreaterThan(first.right);
    else {
      expect(layout.right).toBeLessThan(first.left);
      expect(layout.lines.length).toBeGreaterThan(1);
      expect(layout.lines[1].left).toBeCloseTo(first.left,0);
    }
  }
});
