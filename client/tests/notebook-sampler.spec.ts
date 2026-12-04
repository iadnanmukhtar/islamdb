import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
const sampler = readFileSync(new URL("../../docs/markdown-audit/Notebook-Markdown-Sampler.md",import.meta.url),"utf8");

for (const width of [390,1440]) test("sampler formatting follows the source hierarchy at " + width, async ({page}) => {
  await page.setViewportSize({width,height:900});
  await page.goto("/notebook?title=Sampler");
  const dialog = page.getByRole("dialog",{name:"Personal note"});
  await dialog.getByRole("button",{name:"Beta editor"}).click();
  await dialog.getByRole("textbox",{name:"Live Markdown note"}).fill(sampler);
  await dialog.getByRole("textbox",{name:"Title",exact:true}).focus();
  const sizes: number[][] = [];
  for (const mode of [".notebook-live-editor",".notebook-note-preview"]) {
    if (mode.includes("preview")) await dialog.getByRole("button",{name:"Preview note",exact:true}).click();
    const paper = dialog.locator(".notebook-note-paper");
    const report = await paper.evaluate(async (paper,mode) => {
      const seen = new Set<string>(), sizes: number[] = [];
      const labels = ["Notebook Markdown sampler","Heading two","Heading three","Heading four","Heading five","Heading six"];
      for (let top = 0; top < paper.scrollHeight + paper.clientHeight; top += Math.max(100,paper.clientHeight/2)) {
        paper.scrollTop = top;
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const root = paper.querySelector(mode)!;
        for (const h of root.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
          const level = labels.indexOf(h.textContent!.trim());
          if (level >= 0) sizes[level] = parseFloat(getComputedStyle(h).fontSize);
          if (h.textContent!.trim() === "Anchor target") seen.add("anchor");
        }
        const ayah = root.querySelector(".quran-ayah-end-marker");
        if (ayah?.textContent === "۝٢٥٥" && getComputedStyle(ayah).fontFamily.includes("Hafs")) seen.add("ayah marker");
        if (root.querySelector(".community-toc a")) seen.add("contents");
        if (root.querySelector("dl dd")?.textContent?.includes("First definition")) seen.add("definitions");
        if (root.querySelector("pre .hljs-number")) seen.add("code");
        if (root.textContent?.includes("😂") && root.textContent.includes("©")) seen.add("symbols");
        if (Array.from(root.querySelectorAll("sup")).some(s => s.textContent === "[3]")) seen.add("inline note");
        if (Array.from(root.querySelectorAll("th")).some(h => h.textContent === "Right cell" && getComputedStyle(h).textAlign === "right")) seen.add("table");
        if (Array.from(root.querySelectorAll(".notebook-parallel")).some(row => row.children[1]?.getBoundingClientRect().x > row.children[0]?.getBoundingClientRect().x)) seen.add("columns");
        if (root.querySelector("p[dir=rtl] .notebook-arabic")) seen.add("Arabic");
      }
      return {seen:[...seen],sizes};
    },mode);
    expect(report.seen.sort(),mode).toEqual(["ayah marker","anchor","contents","definitions","code","symbols","inline note","table","columns","Arabic"].sort());
    expect(report.sizes).toHaveLength(6);
    for (let i=1;i<6;i++) expect(report.sizes[i-1]).toBeGreaterThan(report.sizes[i]);
    sizes.push(report.sizes);
    if (mode.includes("live")) {
      await paper.evaluate(el => { el.scrollTop = 0; });
      await dialog.locator(".community-toc").getByRole("link",{name:"Heading four", exact:true}).click();
      await expect(dialog.locator(".cm-line").filter({hasText:"#### Heading four"})).toBeVisible();
    }
  }
  expect(sizes[0]).toEqual(sizes[1]);
});
