import { expect, test } from "@playwright/test";

test("Print uses current Markdown and paginates the complete formatted note", async ({page}, info) => {
  const markdown = [
    "---", "privateMetadata: omit-me", "---",
    "@[toc]", "", "# Bilingual notes", "",
    "![Test illustration](/print-sample.svg)", "",
    "*Prophetic words* and _ordinary emphasis_ with ==highlight== and __underline__.", "",
    "> [!TIP] A formatted callout", "> Keep **this** together.", "",
    "Translation || الْحَمْدُ لِلَّهِ", "",
    "Term", ": Its definition", "", "- [x] Complete", "- [ ] Pending", "",
    "## References", "", "A footnote[^1], H~2~O and X^2^.", "",
    "[^1]: Footnote content.", "", "-# A smaller annotation", "",
    "<center>Centered words</center>", "",
    '<span style="color: red">Colored words</span>', "",
    "| Left | Right |", "| --- | ---: |", "| Alpha | Beta |", "",
    "```json", '{"field": 123}', "```", "",
    "<details><summary>Details</summary>Printable detail</details>", "",
    "%% Private drafting text %%", "",
    ...Array.from({length:80}, (_,i) => "Passage " + (i+1) + ". A paragraph for pagination.\n"),
    "End of note.",
  ].join("\n");
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen","1");
    window.print = () => new Promise<void>(resolve => {
      document.documentElement.dataset.printReady = "yes";
      window.addEventListener("finish-test-print", () => resolve(), {once:true});
    });
  });
  await page.route("**/print-sample.svg", r => r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="10"><rect width="40" height="10" fill="#255c44"/></svg>'}));
  await page.goto("/notebook?title=Notebook%20print");
  const dialog = page.getByRole("dialog", {name:"Personal note"});
  await dialog.getByLabel("Switch to Markdown editing").click();
  await dialog.locator("#notebook-editor").fill(markdown);
  await dialog.getByLabel("Print / Save as PDF").click();
  await expect(page.locator("html")).toHaveAttribute("data-print-ready","yes");
  await page.emulateMedia({media:"print"});
  const article = page.locator(".notebook-print-body");
  await expect(article).toBeVisible();
  await expect(page).toHaveTitle("Notebook print");
  expect(await article.locator("img").evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  const destination = await article.locator(".footnote-ref a").getAttribute("href");
  await expect(article.locator(destination!)).toHaveCount(1);
  await expect(article.locator(".notebook-parallel")).toHaveCSS("display","grid");
  await expect(article.locator(".source-prophetic-speech")).toHaveCSS("color","rgb(27, 123, 0)");
  await expect(article.locator(".source-italic")).toHaveCSS("font-style","italic");
  for (const selector of ["mark", ".notebook-underline", ".community-toc", ".markdown-callout-tip", "dt",
    "input:checked", "input:not(:checked)", ".footnotes", "sub", "sup", ".notebook-subtext",
    "center","table td","pre code .hljs-number","details[open]"])
    await expect(article.locator(selector).first(), selector).toBeVisible();
  await expect(article.getByText("Colored words")).toHaveCSS("color","rgb(255, 0, 0)");
  await expect(article).not.toContainText("omit-me");
  await expect(article).not.toContainText("Private drafting text");
  await expect(article).toHaveText(/End of note\.[\s\S]*Footnote content\./);
  await page.pdf({path:info.outputPath("notebook.pdf"), format:"A4", printBackground:true});
  await page.evaluate(() => window.dispatchEvent(new Event("finish-test-print")));
  await expect(article).toHaveCount(0);
});

test("full-screen print includes folded sections and preserves the reading position", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen","1");
    window.print = () => {
      document.documentElement.dataset.printed = document.querySelector(".notebook-print-body")?.textContent || "";
    };
  });
  await page.goto("/notebook?title=Folded");
  const dialog = page.getByRole("dialog",{name:"Personal note"});
  await dialog.getByLabel("Switch to Markdown editing").click();
  await dialog.locator("#notebook-editor").fill("# Section\n\nBody inside the fold.\n\n> [!TIP] Callout");
  await dialog.getByLabel("Preview note").click();
  await dialog.getByLabel("Expand note").click();
  await dialog.getByLabel("Collapse Section").click();
  const paper = dialog.locator(".notebook-note-paper");
  const top = await paper.evaluate(el => el.scrollTop);
  await dialog.getByLabel("Print / Save as PDF").click();
  await expect(page.locator("html")).toHaveAttribute("data-printed", /Body inside the fold/);
  await expect(dialog.getByLabel("Expand Section")).toBeVisible();
  expect(await paper.evaluate(el => el.scrollTop)).toBe(top);
});
