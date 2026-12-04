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
    "A^[inline] [^٧] [^later] [^٧].",
    "",
    "[^later]: second definition",
    "    continuation",
    "[^٧]: first definition",
    "",
    "Pasted[^later]",
    "",
    "[^later]: pasted definition",
    "",
    "unresolved[^x] and again[^x]",
    "",
    "[^unused]: orphan",
    "",
    "`[^sample]` and \\[^escape]",
    "",
    "~~~",
    "[^fence]: code",
    "~~~",
  ].join("\r\n");
  const expected = source
    .replaceAll("[^٧]", "[^٢]")
    .replace(" [^later]", " [^3]")
    .replace("[^later]: second", "[^3]: second")
    .replaceAll("[^later]", "[^4]")
    .replaceAll("[^x]", "[^5]")
    .replace("[^unused]", "[^6]");
  expect(applyFootnoteChanges(source, noteFootnoteChanges(source))).toBe(
    expected,
  );
  expect(noteFootnoteChanges(expected)).toEqual([]);
});

for (const action of ["blur", "preview", "save", "close"]) {
  test("pasted footnotes are tidied on " + action, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("notebook-beta-editor", "true");
      sessionStorage.setItem("sunnah-seen", "1");
    });
    const title = "Tidy " + action;
    await page.goto("/notebook?title=" + encodeURIComponent(title));
    const editor = page.getByLabel("Live Markdown note");
    const source = "First[^9] second[^4] repeat[^9]\n\n[^4]: B\n[^9]: A";
    const expected = "First[^1] second[^2] repeat[^1]\n\n[^2]: B\n[^1]: A";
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

test("definitions stay at their authored positions across notebook editors and collect below the preview", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("notebook-beta-editor", "true");
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.goto("/notebook?title=Definition%20placement");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("Opening paragraph.\n\nFinal paragraph.");
  await editor.locator(".cm-line").first().click();
  await page.getByLabel("Insert footnote").click();
  await page.keyboard.insertText("Local detail.");
  await expect(editor).toHaveText(/Opening.*Local detail\..*Final paragraph\./s);
  await page.getByRole("button", { name: "Beta editor" }).click();
  const rich = page.locator(".notebook-edit-body .community-rich-input");
  await expect(rich).toHaveText(/Opening.*Local detail\..*Final paragraph\./s);
  await rich.getByText("Local detail.", {exact:true}).click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" More.");
  await page.getByLabel("Switch to Markdown editing").click();
  const source = page.locator("#notebook-editor");
  await expect(source).toHaveValue(/Opening[\s\S]*\[\^1\]: Local detail\. More\.[\s\S]*Final paragraph\./);
  await page.getByLabel("Preview note").click();
  const preview = page.getByLabel("Note preview");
  await expect(preview).toHaveText(/Opening.*Final paragraph\..*Local detail\. More\./s);
  await expect(preview.locator(".footnotes li")).toContainText("Local detail.");
});
