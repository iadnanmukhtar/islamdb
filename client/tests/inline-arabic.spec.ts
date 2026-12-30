import { expect, test, type Locator } from "@playwright/test";

const sample = [
  "# First",
  "## Heading الناس and `الناس`",
  "### Third",
  "#### Fourth",
  "##### Fifth",
  "###### Sixth",
  "-# Caption",
  "Words الناس and `الناس`, **bold الناس** and _italic الناس_ and *speech الناس*.",
  "- List الناس",
  "> Quote الناس",
  "| Head | Text |\n|---|---|\n| Test | Table الناس |",
  "End[^1]",
  "[^1]: Footnote الناس and `الناس`.",
  "End of sample",
].join("\n\n");

async function checkTypography(root: Locator) {
  const headings = root.locator("h1,h2,h3,h4,h5,h6");
  await expect(headings).toHaveCount(6);
  const size = (element: Locator) =>
    element.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const body = await size(root.locator("p,.cm-line").filter({hasText: "Words"}).first());
  for (const [index, scale] of [1.8, 1.46, 1.22, 1.08, 1, 1].entries()) {
    expect((await size(headings.nth(index))) / body).toBeCloseTo(scale);
  }
  const stylesByLevel = await headings.evaluateAll(nodes => nodes.map(node => {
    const { fontWeight, color } = getComputedStyle(node);
    return { fontWeight, color };
  }));
  expect(stylesByLevel.map(h => h.fontWeight)).toEqual(["800", "730", "700", "600", "700", "550"]);
  expect(stylesByLevel[4].color).toBe(stylesByLevel[5].color);
  expect((await size(root.locator(".notebook-subtext"))) / body).toBeCloseTo(.8);
  expect((await size(root.locator(".footnotes p, .community-footnote-body").first())) / body).toBeCloseTo(.84);

  const runs = root.locator(".notebook-arabic, .markdown-inline-arabic");
  await expect(runs).toHaveCount(12);
  const styles = await runs.evaluateAll((elements) =>
    elements.map((el) => {
      const css = getComputedStyle(el);
      const parent = getComputedStyle(el.parentElement!);
      return {
        ratio: parseFloat(css.fontSize) / parseFloat(parent.fontSize),
        family: css.fontFamily,
        weight: css.fontWeight,
        style: css.fontStyle,
      };
    }),
  );
  for (const style of styles) {
    expect(style.ratio).toBeCloseTo(1.3);
    expect(style.family).toContain("Kitab");
  }
  expect(styles.slice(0, 5).map((s) => s.weight)).toEqual(["730", "730", "400", "400", "700"]);
  expect(styles.slice(5, 7).map((s) => s.style)).toEqual(["italic", "normal"]);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1280]) {
  test(
    "inline Arabic follows local typography in Notes and print at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() => {
        window.print = () => new Promise<void>(() => {});
      });
      await page.goto("/notebook?title=Typography");
      await page.getByLabel("Live Markdown note").fill(sample);
      await checkTypography(page.locator(".notebook-live-editor"));
      await page.getByRole("button", { name: "Save note", exact: true }).click();
      await checkTypography(page.locator(".notebook-note-preview"));
      if (width < 768) await page.getByLabel("More note actions", { exact: true }).click();
      await page.getByLabel("Print / Save as PDF").click();
      await page.locator(".notebook-print-body").waitFor({ state: "attached" });
      await page.emulateMedia({ media: "print" });
      await checkTypography(page.locator(".notebook-print-body"));
    },
  );

  test(
    "Easy Tajwid scales plain and marked Arabic in paragraphs and footnotes at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/quran/tafsir/easy-tajwid/quran:114:1");
      const body = page.locator(".tafsir-commentary .prose[lang=en]").first();
      for (const selector of [
        "p[dir=ltr] .markdown-inline-arabic",
        ".footnotes .notebook-arabic",
        ".footnotes .markdown-inline-arabic",
      ]) {
        const run = body.locator(selector).first();
        await expect(run).toHaveCSS("font-family", /Kitab/);
        const ratio = await run.evaluate(
          (el) =>
            parseFloat(getComputedStyle(el).fontSize) /
            parseFloat(getComputedStyle(el.parentElement!).fontSize),
        );
        expect(ratio).toBeCloseTo(1.3);
      }
    },
  );
}

test("Community writer uses the same inline styles", async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "writer", token: "fixture" })),
  );
  await page.route("**/api/v1/community/posts**", (r) =>
    r.fulfill({ json: { post: { id: 88, version: 1, status: "draft" } } }),
  );
  await page.goto("/community/write?kind=article");
  await page.getByRole("textbox", { name: "Article", exact: true }).fill(sample);
  await checkTypography(page.locator(".publishing-markdown .notebook-live-editor").first());
});

test("the formatting guide uses the shared emphasis and heading weights", async ({ page }) => {
  await page.goto("/help/markdown");
  await expect(page.locator(".notebook-format-preview strong").first()).toHaveCSS(
    "font-weight",
    "700",
  );
  await expect(page.locator(".notebook-format-preview [data-example-heading='1']").first()).toHaveCSS(
    "font-weight",
    "800",
  );
});
