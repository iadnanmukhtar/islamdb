import { expect, test } from "@playwright/test";

test("Mermaid fences render in the editor, preview and print while keeping editable source", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    window.print = () => {
      document.documentElement.dataset.printedDiagrams =
        String(document.querySelectorAll(".notebook-print-body img.notebook-mermaid").length);
    };
  });
  await page.goto("/notebook?title=Diagrams");
  const dialog = page.getByRole("dialog", {name: "Personal note"});
  const editor = dialog.getByLabel("Live Markdown note");
  await editor.fill([
    "```mermaid", "flowchart LR", "  A[Read] --> B[Reflect]", "```", "",
    "~~~mermaid", "sequenceDiagram", "  Reader->>Notes: Save", "~~~", "",
    "```mermaid", "invalid diagram", "```", "",
    "```text", "ordinary code", "```", "", "End",
  ].join("\n"));
  await dialog.getByLabel("Title", {exact: true}).focus();
  const diagrams = dialog.locator("img.notebook-mermaid");
  await expect(diagrams).toHaveCount(2, {timeout: 15000});
  await diagrams.first().click();
  await expect(editor).toContainText("A[Read] --> B[Reflect]");
  await dialog.getByLabel("Save note", {exact: true}).click();
  await expect(diagrams).toHaveCount(2);
  await expect(dialog.locator("pre code.language-mermaid")).toHaveText(/invalid diagram/);
  await expect(dialog.locator("pre code.language-text")).toHaveText(/ordinary code/);
  await dialog.getByLabel("Print / Save as PDF").click();
  await expect(page.locator("html")).toHaveAttribute("data-printed-diagrams", "2");
});
