import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
const sampler = readFileSync(new URL("../../docs/markdown-audit/Notebook-Markdown-Sampler.md",import.meta.url),"utf8");

for (const width of [390,1440]) test("sampler formatting follows the source hierarchy at " + width, async ({page}) => {
  await page.setViewportSize({width,height:900});
  await page.goto("/notebook?title=Sampler");
  const dialog = page.getByRole("dialog",{name:"Personal note"});
  await dialog.getByRole("textbox",{name:"Live Markdown note"}).fill(sampler);
  await dialog.getByRole("textbox",{name:"Title",exact:true}).focus();
  const sizes: number[][] = [];
  for (const mode of [".notebook-live-editor",".notebook-note-preview"]) {
    if (mode.includes("preview")) {
      await dialog.getByRole("button",{name:"Save note",exact:true}).click();
      await expect(dialog.getByRole("img",{name:"Reading workflow"})).toBeVisible();
    }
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
        if (Array.from(root.querySelectorAll("sup")).some(s => s.textContent === "[edition]")) seen.add("named note");
        if (Array.from(root.querySelectorAll("th")).some(h => h.textContent === "Right cell" && getComputedStyle(h).textAlign === "right")) seen.add("table");
        for (const row of root.querySelectorAll(".notebook-parallel")) {
          const rtl = row.querySelector(".notebook-parallel-cell > :dir(rtl)");
          const ltr = row.querySelector(".notebook-parallel-cell > :dir(ltr)");
          if (rtl && ltr && ltr.getBoundingClientRect().right <= rtl.getBoundingClientRect().left &&
              getComputedStyle(ltr).textAlign === "left" && getComputedStyle(rtl).textAlign === "right") seen.add("columns");
        }
        if (root.querySelector("p[dir=rtl] .notebook-arabic")) seen.add("Arabic");
      }
      return {seen:[...seen],sizes};
    },mode);
    expect(report.seen.sort(),mode).toEqual(["ayah marker","anchor","contents","definitions","code","symbols","inline note","named note","table","columns","Arabic"].sort());
    expect(report.sizes).toHaveLength(6);
    for (let i=1;i<6;i++) expect(report.sizes[i-1]).toBeGreaterThan(report.sizes[i]);
    sizes.push(report.sizes);
    if (mode.includes("live")) {
      const assertRowAlignment = async () => {
        // A resize can remount the virtualized rows outside the viewport.
        await paper.evaluate(async el => {
          for (let top = 0; top < el.scrollHeight; top += el.clientHeight / 2) {
            el.scrollTop = top;
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            if (el.querySelector('[data-note-line="100"]')) break;
          }
        });
        await dialog.locator(".notebook-live-editor dt").first().evaluate(el =>
          el.scrollIntoView({block:"nearest"}));
        await expect.poll(() => dialog.evaluate(root => {
          const rows = Array.from(root.querySelectorAll(".notebook-numbered-widget [data-note-row]"));
          return rows.map(row => Array.from(root.querySelectorAll("[data-note-line]")).find(label =>
            Math.abs(label.getBoundingClientRect().top - row.getBoundingClientRect().top) < 2)?.textContent);
        })).toEqual(["95","97","98","100","101","102"]);
      };
      await assertRowAlignment();
      await page.setViewportSize({width:width === 390 ? 1440 : 390,height:900});
      await assertRowAlignment();
      await page.setViewportSize({width,height:900});
      await paper.evaluate(el => { el.scrollTop = 0; });
      await dialog.locator(".community-toc").getByRole("link",{name:"Heading four", exact:true}).click();
      await expect(dialog.locator(".cm-line").filter({hasText:"#### Heading four"})).toBeVisible();
    }
  }
  expect(sizes[0]).toEqual(sizes[1]);
});

test("footer keeps manual and prose tags without indexing Markdown examples or style colors", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Tags");
  const dialog = page.getByRole("dialog", {name:"Personal note"});
  const footer = dialog.getByRole("button", {name:"Edit note tags"});
  await footer.click();
  const input = dialog.getByLabel("Tags separated by spaces");
  await input.fill("sample");
  await input.press("Enter");
  const editor = dialog.getByLabel("Live Markdown note");
  await editor.fill('<span style="color: #156080; background-color: #fff0be">Styled span</span>\n\n#reflection and `#example`');
  await expect(footer.locator("span")).toHaveText(["reflection","sample"]);
  await editor.fill(sampler);
  await expect(footer.locator("span")).toHaveText(["sample"]);
});

test("tag suggestions complete the active word and reuse existing spelling", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.goto("/notebook?title=Tag%20source");
  await page.getByLabel("Live Markdown note").fill("Reading #Reflection and #Reference");
  await page.getByLabel("Live Markdown note").press("Control+s");
  await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  await page.goto("/notebook?title=Tag%20destination");
  await page.getByRole("button",{name:"Edit note tags"}).click();
  const field = page.getByRole("combobox",{name:"Tags separated by spaces"});
  await field.fill("sample refl");
  await expect(page.getByRole("option",{name:"Reflection",exact:true})).toBeVisible();
  await field.press("Enter");
  await expect(field).toHaveValue("sample Reflection ");
  await field.pressSequentially("re");
  await expect(page.getByRole("option",{name:"Reflection",exact:true})).toHaveCount(0);
  await page.getByRole("option",{name:"Reference",exact:true}).click();
  await expect(field).toHaveValue("sample Reflection Reference ");
  await field.fill("sample Reflection Reference REFLECTION");
  await field.press("Tab");
  await expect(page.getByLabel("Edit note tags").locator("span")).toHaveText(["sample","Reflection","Reference"]);
});

test("renaming a tag merges labels across notes and preserves literal Markdown", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  for (const [title,source] of [["One","Reading #Review with `#Review` and \\#Review."],["Two","Second note"]]) {
    await page.goto("/notebook?title=" + title);
    const editor = page.getByLabel("Live Markdown note");
    await editor.fill(source);
    await page.getByLabel("Edit note tags").click();
    await page.getByLabel("Tags separated by spaces").fill(title === "One" ? "Study" : "Review Study");
    await page.getByLabel("Tags separated by spaces").press("Tab");
    await editor.press("Control+s");
    await expect(page.getByText("Saved on this device.", {exact:true}).first()).toBeVisible();
  }
  await page.goto("/notebook");
  const actions = page.getByLabel("Tag actions", {exact:true}).filter({visible:true});
  await expect(page.getByRole("button",{name:"Rename tag",exact:true})).toHaveCount(0);
  await actions.press("Enter");
  await actions.press("Escape");
  await expect(page.getByRole("button",{name:"Rename tag",exact:true})).toHaveCount(0);
  await actions.click();
  await page.getByRole("button",{name:"Rename tag",exact:true}).click();
  const dialog = page.getByRole("dialog",{name:"Rename tag"});
  await dialog.getByLabel("Existing tag").selectOption("Review");
  await dialog.getByLabel("New tag name").fill("Study");
  await expect(dialog).toContainText("Merge into the existing tag across 2 notes");
  await dialog.getByRole("button",{name:"Rename tag",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".notebook-tile-tags")).toHaveText(["Study","Study"]);
  await page.getByRole("button",{name:"Open note: One"}).click();
  const editor = page.getByLabel("Live Markdown note");
  await editor.press("ControlOrMeta+a");
  await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
  await editor.press("ControlOrMeta+c");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Reading #Study with `#Review` and \\#Review.");
  await page.setViewportSize({width:390,height:850});
  await page.getByLabel("More notebook actions").click();
  await page.getByRole("button",{name:"Rename tag",exact:true}).click();
  await dialog.getByLabel("New tag name").fill("Reading");
  await dialog.getByRole("button",{name:"Cancel"}).click();
  await expect(page.getByRole("dialog",{name:"Personal note"})).toBeVisible();
  await expect(page.getByLabel("Edit note tags").locator("span")).toHaveText(["Study"]);
  await page.getByLabel("More notebook actions").click();
  await page.getByRole("button",{name:"Rename tag",exact:true}).click();
  await dialog.getByLabel("New tag name").fill("Reading");
  await dialog.getByRole("button",{name:"Rename tag",exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Edit note tags").locator("span")).toHaveText(["Reading"]);
});
