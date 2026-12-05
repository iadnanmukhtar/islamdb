import { test, expect } from "@playwright/test";

for (const width of [390,1440]) test("Notebook formatting guide at " + width, async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.setViewportSize({width, height:900});
  await page.goto("/notebook");
  await page.getByRole("button",{name:"Notebook help"}).click();
  const guide = page.getByRole("dialog",{name:"Taking notes"});
  const choose = async (topic: string) => {
    if (width < 700) await guide.getByRole("combobox",{name:"Topic",exact:true}).selectOption({label:topic});
    else await guide.getByRole("button",{name:topic,exact:true}).click();
  };
  await expect(guide.locator(".source-prophetic-speech")).toHaveCSS("font-style","italic");
  await choose("Headings & structure");
  await expect(guide.locator(".notebook-format-preview h6")).toHaveText("Note");
  await expect(guide.locator(".community-toc a")).toHaveText("Reading list");
  await choose("Lists & quotations");
  await expect(guide.locator(".markdown-callout-tip")).toBeVisible();
  await choose("Arabic & parallel text");
  await expect(guide.locator(".notebook-parallel").first()).toHaveCSS("display","grid");
  await choose("Links & footnotes");
  await expect(guide.locator(".footnotes")).toHaveCount(2);
  await choose("Tables & code");
  await expect(guide.locator(".notebook-format-preview th").last()).toHaveCSS("text-align","right");
  await choose("Mermaid diagrams");
  await expect(guide.getByRole("img",{name:"Reading workflow"})).toBeVisible();
  await choose("Images & files");
  await expect(guide.getByRole("img",{name:"Notebook icon"}).first()).toHaveCSS("width","48px");
  await expect(guide.getByText("Reading list.pdf",{exact:true})).toHaveCSS("display","inline-flex");
  await expect(guide.locator(".markdown-video-preview")).toBeVisible();
  await choose("HTML formatting");
  await guide.getByText("Edition details",{exact:true}).click();
  await expect(guide.locator("details[open]")).toContainText("Second printing");
  expect(await guide.evaluate(el=>el.scrollWidth <= el.clientWidth)).toBe(true);
  await choose("Using your notebook");
  await guide.getByText("Start a note",{exact:true}).click();
  await expect(guide.getByRole("link",{name:"My Settings"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await page.goto("/notebook?title=Guide");
  await page.getByRole("button",{name:"Markdown help",exact:true}).click();
  await expect(page.getByRole("dialog",{name:"Notebook formatting guide",exact:true}).getByText("Underline and Arabic overline")).toBeVisible();
});

test("a local note shows its video card before the footnotes", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=Recitation");
  const url = "https://www.youtube.com/watch?v=Loj4DmcjwVM&t=12";
  await page.getByLabel("Live Markdown note").fill([
    `[Recitation](${url}) and [repeat](${url}).[^1]`,
    "%% [Draft](https://example.org/draft.mp4) %%",
    "[^1]: [Source](https://example.org/source.mp4)",
  ].join("\n\n"));
  await page.getByLabel("Save note", { exact: true }).click();
  const preview = page.getByLabel("Note preview", { exact: true });
  const card = preview.locator(".markdown-video-preview");
  await expect(card).toHaveCount(1);
  await expect(card).toHaveAttribute("href", url);
  await expect(card.locator("strong")).toHaveText("Recitation");
  await expect(card.locator("img")).toHaveAttribute("src", /ytimg\.com\/vi\/Loj4DmcjwVM\//);
  await expect(card.locator("img")).toBeVisible();
  await expect(preview.locator(".markdown-video-previews + .footnotes-sep")).toBeAttached();
});
