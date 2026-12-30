import { test, expect } from "@playwright/test";

for (const width of [390,1440]) test("Notebook formatting guide at " + width, async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
  await page.setViewportSize({width, height:900});
  await page.goto("/notebook");
  await expect(page.getByRole("link", {name:"Notebook help"})).toHaveAttribute("href", "/help/notebook");
  await page.goto("/help/notebook");
  const install = page.locator("#install-notebook");
  await expect(install).toBeInViewport();
  await expect(install).toHaveText("Install the Notebook app");
  const topic = width < 992 ? ".help-navigation .chapter-headings-current" : '.help-rail a[aria-current="location"]';
  await expect(page.locator(topic)).toHaveText("Install the Notebook app");
  expect(await page.locator("main.help-page").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.getByRole("heading", {name:"Start a note"})).toBeVisible();
  const shareIcon = page.locator("#share-a-read-only-note + p .bi-share");
  await expect(shareIcon).toHaveCount(1);
  expect(await shareIcon.evaluate(icon => getComputedStyle(icon, "::before").maskImage)).toContain("url(");
  if (width < 992) {
    const topics = page.getByRole("navigation", { name: "Guide sections" });
    await topics.locator("summary").click();
    await topics.locator('a[href="#share-a-read-only-note"]:visible').click();
    await expect(page.locator("#share-a-read-only-note")).toBeInViewport();
  } else {
    const rail = await page.getByRole("complementary", {name:"Guide topics"}).boundingBox();
    const body = await page.locator(".help-content").boundingBox();
    expect(rail!.x).toBeGreaterThan(body!.x + body!.width);
  }
  await page.getByRole("link", {name:"Markdown guide", exact:true}).click();
  const guide = page.locator("main.help-page");
  await expect(guide.locator(".source-prophetic-speech")).toHaveCSS("font-style","italic");
  await expect(guide.locator('[data-example-heading="6"]')).toHaveText("Note");
  await expect(guide.locator(".community-toc a")).toHaveText("Reading list");
  await expect(guide.locator(".markdown-callout-tip")).toBeVisible();
  await expect(guide.locator(".notebook-parallel").first()).toHaveCSS("display","grid");
  await expect(guide.locator(".footnotes")).toHaveCount(2);
  await expect(guide.locator(".notebook-format-preview th").first()).toHaveCSS("text-align","left");
  await expect(guide.getByRole("img",{name:"Reading workflow"})).toBeVisible();
  await expect(guide.getByRole("img",{name:"Notebook icon"}).first()).toHaveCSS("width","48px");
  await expect(guide.getByText("Reading list.pdf",{exact:true})).toHaveCSS("display","inline-flex");
  await expect(guide.locator(".markdown-video-preview")).toBeVisible();
  await guide.getByText("Edition details",{exact:true}).click();
  await expect(guide.locator(".notebook-format-preview details[open]")).toContainText("Second printing");
  expect(await guide.evaluate(el=>el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.goto("/notebook?title=Guide");
  const opened = page.waitForEvent("popup");
  await page.getByRole("link", {name:"Markdown help",exact:true}).click();
  await expect((await opened).getByRole("heading", {name:"Markdown guide", exact:true})).toBeVisible();
});

test("Notebook browser instructions work on a phone without JavaScript", async ({ browser, baseURL }) => {
  const page = await browser.newPage({baseURL, javaScriptEnabled:false, viewport:{width:375,height:812}});
  try {
    await page.goto("/help/notebook#install-notebook");
    const instructions = page.locator(".notebook-install");
    await expect(instructions.locator("details[open] summary")).toHaveText("Google Chrome");
    await expect(instructions.getByText(/Install page as app/)).toBeVisible();
    for (const [name, steps] of [
      ["Safari", /Add to Dock/],
      ["Microsoft Edge", /Install this site as an app/],
      ["Mozilla Firefox", /Add automatically/],
    ] as const) {
      const summary = instructions.getByText(name, {exact:true});
      const action = instructions.getByText(steps);
      await expect(action).toBeHidden();
      await summary.click();
      await expect(action).toBeVisible();
      await summary.press("Enter");
      await expect(action).toBeHidden();
    }
    expect(await instructions.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  } finally {
    await page.close();
  }
});

test("Notebook installation links open each reader's standalone editor and keep the guide open", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/help/notebook#install-notebook");
  for (const [name, path] of [["Ḥadīth Unlocked", "/notebook"], ["Quran Unlocked", "/quran/notebook"]]) {
    const link = page.getByRole("link", {name: "Open on " + name});
    const opened = page.waitForEvent("popup");
    await link.click();
    const app = await opened;
    await expect(app).toHaveURL(path + "/app");
    await expect(app.locator('link[rel="manifest"]')).toHaveAttribute("href", path + "/manifest.webmanifest");
    await expect(app.getByLabel("Live Markdown note")).toBeVisible();
    await app.close();
    await expect(page).toHaveURL(/\/help\/notebook#install-notebook$/);
  }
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

test("public help guides are linked, indexable, and readable without JavaScript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto("/about");
    await page.getByRole("contentinfo").getByRole("link", { name: "Help", exact: true }).click();
    const sitemap = await (await context.request.get("/sitemap-1.txt")).text();
    for (const slug of ["markdown", "notebook", "notebook/sampler", "mudhakkir", "community", "quran", "hadith"]) {
      const path = "/help/" + slug;
      await page.locator('main a[href="' + path + '"]').click();
      await expect(page.locator("main h1")).toHaveCount(1);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(path, baseURL).href);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /\S/);
      expect(sitemap.split("\n")).toContain(new URL(path, baseURL).href);
      const crumbs = page.getByRole("navigation", {name:"Breadcrumb"});
      await expect(crumbs.locator('[aria-current="page"]')).toHaveText(slug === "notebook/sampler" ? "Notebook Sampler" : await page.locator("main h1").innerText());
      await crumbs.getByRole("link", { name: "Help", exact: true }).click();
    }
    const legacy = await context.request.get("/quran/review?help", { maxRedirects: 0 });
    expect(legacy.status()).toBe(301);
    expect(legacy.headers().location).toContain("/help/mudhakkir");
  } finally {
    await context.close();
  }
});

test("help navigation follows the visible topic while scrolling in either direction", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  for (const slug of ["markdown", "notebook", "mudhakkir", "community", "quran", "hadith"]) {
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto("/help/" + slug);
    const headings = page.locator(".help-content section > h2[id]");
    const rail = page.getByRole("navigation", { name: "Guide topics" });
    // Explore two headings that can both reach the reading line, even on shorter guides.
    for (const index of (["community", "quran", "hadith"].includes(slug) ? [1, 0] : [3, 1])) {
      const heading = headings.nth(index);
      await heading.evaluate(el => el.scrollIntoView({ behavior: "instant" }));
      await expect(rail.locator('[aria-current="location"]')).toHaveAttribute("href", "#" + await heading.getAttribute("id"));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    await expect(page.locator(".help-navigation .chapter-headings-current")).toHaveText(await headings.last().innerText());
    await expect(page).toHaveURL(new RegExp("/help/" + slug + "$"));
  }
});
