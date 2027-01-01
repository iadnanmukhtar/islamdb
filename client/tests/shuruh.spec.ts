import { expect, test, type Locator } from "@playwright/test";

async function checkSwitcherBackground(root: Locator) {
  const row = root.locator(".commentary-book-switcher");
  await expect(row).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(row.locator(".book-switch-summary")).toHaveCSS("background-color", "rgb(255, 255, 255)");
}

async function checkColumnControls(panel: Locator) {
  const controls = panel.locator(".book-language-controls");
  await expect(controls).toBeVisible();
  expect(await controls.evaluate(el => {
    const [en,ar] = [...el.children].map(x => x.getBoundingClientRect());
    const columns = el.nextElementSibling!.getBoundingClientRect();
    return en.bottom <= columns.top && ar.bottom <= columns.top &&
      en.right < columns.left + columns.width/2 && ar.left > columns.left + columns.width/2;
  })).toBe(true);
}

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1440]) {
  test(`Standalone introductions and hadith scale with reader zoom at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:850});
    const metrics = async (root: string) => {
      const columns = page.locator(root).first();
      await columns.waitFor({state:"attached", timeout:8000});
      return Promise.all(["en", "ar"].map(async lang => {
        const prose = columns.locator(`.prose:lang(${lang})`).first();
        return prose.evaluate(el => {
          const {fontFamily, fontSize, fontWeight, lineHeight} = getComputedStyle(el.querySelector("p") || el);
          const headings = [1,2,3,4,5,6].map(level => {
            const heading = document.createElement("h" + level);
            el.append(heading);
            const size = parseFloat(getComputedStyle(heading).fontSize);
            heading.remove();
            return Number((size / parseFloat(fontSize)).toFixed(2));
          });
          return {fontFamily, fontSize, fontWeight, lineHeight, headings};
        });
      }));
    };
    await page.goto("/quran/tafsir/mokhtasar/quran:2:255");
    const reference = await metrics(".tafsir-commentary .hadith-explanation-columns");
    expect(parseFloat(reference[0].lineHeight)).toBeCloseTo(parseFloat(reference[0].fontSize) * (width < 768 ? 1.55 : 1.58));
    expect(parseFloat(reference[1].lineHeight)).toBeCloseTo(parseFloat(reference[1].fontSize) * 1.58);
    const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    for (const [path, roots] of [
      ["/quran/12/introduction", ["main .passage-columns"]],
      ["/hisn/introduction/1", ["main .passage-columns"]],
      ["/bukhari:1", [".hadith-reading-record .passage-columns"]],
      ["/bukhari/1/1", [".chapter-stream .hadith-record .passage-columns"]],
    ] as const) {
      await page.goto(path);
      await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
      for (const root of roots) expect(await metrics(root), path).toEqual(reference);
      await page.evaluate(() => document.documentElement.style.setProperty("--chapter-font-scale", "1.2"));
      for (const root of roots) {
        const [en, ar] = await metrics(root);
        expect(parseFloat(en.fontSize), path).toBeCloseTo(rem);
        for (const column of [en, ar]) {
          expect(column.headings).toEqual([1.8,1.46,1.22,1.08,1,1]);
        }
        expect(parseFloat(ar.fontSize)).toBeCloseTo(rem * 1.3 * 1.2);
        expect(parseFloat(ar.lineHeight)).toBeCloseTo(parseFloat(ar.fontSize) * 1.58);
      }
    }
  });

  test(`Sharḥ and Tafsir share page and dialog typography at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:850});
    const typography = async (root: string) => {
      const paragraphs = page.locator(root + " .hadith-explanation-columns .prose");
      await expect(paragraphs).toHaveCount(2, {timeout:15000});
      return paragraphs.evaluateAll(columns => columns.map(column => {
        const {fontSize, lineHeight, fontFamily, fontWeight, marginBlockStart, marginBlockEnd} = getComputedStyle(column.querySelector("p") || column);
        return {fontSize, lineHeight, fontFamily, fontWeight, marginBlockStart, marginBlockEnd};
      }));
    };
    await page.goto("/sharh/arbain-ibndaqiq/bukhari:1");
    const full = await typography("#note-sharh-87429");
    await page.goto("/bukhari:1");
    if (width === 390) await page.locator(".shuruh-tabs").getByRole("button", {name:"Both"}).click();
    expect(await typography("#note-sharh-87429")).toEqual(full);
    await checkSwitcherBackground(page.locator("#explanations"));

    await page.goto("/bukhari/1/1");
    await page.locator('article[id="1"]').getByRole("button", {name:/Shurūḥ for Bukhari 1 /}).click();
    if (width === 390) await page.locator(".shuruh-tabs").getByRole("button", {name:"Both"}).click();
    expect(await typography(".shuruh-dialog")).toEqual(full);

    await page.goto("/quran/tafsir/mokhtasar/quran:2:255");
    expect(await typography(".tafsir-commentary")).toEqual(full);
    await page.goto("/quran:2:255");
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.getByLabel("More actions for Quran 2:255", {exact:true}).click();
    await page.getByRole("menuitem", {name:"Tafsir"}).click();
    expect(await typography("dialog .tafsir-commentary")).toEqual(full);
  });

  test(`inline Sharḥ expands and collapses both languages together at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:850});
    await page.goto("/bukhari:1#explanations");
    const panel = page.locator("#note-sharh-87429");
    if (width === 390) {
      await page.locator(".shuruh-tabs").getByRole("button", {name:"Both"}).click();
    } else {
      await checkColumnControls(panel);
    }
    const links = panel.locator(".hadith-explanation-toggle");
    await expect(links).toHaveText(["Read more","عرض المزيد"]);
    await links.first().click();
    await expect(links).toHaveText(["Show less","عرض أقل"]);
    await expect(panel.locator(".reminder-explanation-body.expanded")).toHaveCount(2);
    await links.last().click();
    await expect(links).toHaveText(["Read more","عرض المزيد"]);
    await expect(panel.locator(".reminder-explanation-body.expanded")).toHaveCount(0);
    await expect(links.last()).toBeInViewport();
  });

  test(`heading Shurūḥ matches bookmark size and alignment at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:850});
    await page.goto("/abudawud/1");
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.evaluate(() => document.fonts.ready);
    for (const tag of ["h2", "h3"]) {
      const title = page.locator(`.chapter-heading-title[lang="en"]:has(> ${tag}):has(.reading-action-bar)`).first();
      const bounds = await title.locator(tag).evaluate(el => el.getBoundingClientRect().toJSON());
      const bar = await title.locator(".reading-action-bar").boundingBox();
      expect(bar!.y).toBeGreaterThanOrEqual(bounds.bottom);
      expect(bar!.x).toBeCloseTo(bounds.left, 0);
    }
    const heading = page.locator(".chapter-heading-title:has(> button[data-action-count]):has(.reading-actions)").first();
    const bookmark = heading.locator(".bi-bookmark");
    const book = heading.locator(".bi-book");
    const size = await bookmark.evaluate(el => getComputedStyle(el).fontSize);
    await expect(book).toHaveCSS("font-size", size);
    const center = (icon: Locator) => icon.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.top + rect.height / 2;
    });
    expect(Math.abs(await center(book) - await center(bookmark))).toBeLessThan(1);
    const count = heading.locator("button[data-action-count] span");
    expect(await count.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(parseFloat(size));
    await page.goto("/riyad/0.01");
    await expect(page.locator(".chapter-intro-toolbar .bi-book").first()).toHaveCSS("font-size", size);
  });

  test(`zero counts stay visible and only empty Shurūḥ is disabled at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:850});
    await page.goto("/muslim/1/49#110d");
    const bar = page.locator('article[id="110d"] .reading-action-bar');
    const empty = bar.getByRole("button", {name:"Shurūḥ for Muslim 110d (0)"});
    await expect(empty).toBeVisible();
    await expect(empty).toHaveText("0");
    await expect(empty).toBeDisabled();
    await expect(empty).not.toHaveAttribute("aria-haspopup", "dialog");
    await expect(empty).toHaveCSS("opacity", "0.55");
    await expect(bar.getByRole("button", {name:"Like", exact:true})).toBeEnabled();
    await expect(bar.getByRole("link", {name:"View reflections"})).toHaveAttribute("href", /#comments$/);
    await expect(bar.locator(".bi-bookmark").locator("..")).toHaveCSS("opacity", "1");

    await page.goto("/bukhari/1/1");
    const heading = page.locator('#heading-27837 button[aria-label^="Shurūḥ for"]');
    await expect(heading).toBeVisible();
    await expect(heading).toHaveText("0");
    await expect(heading).toBeDisabled();
    await expect(heading).toHaveCSS("opacity", "0.55");
    await expect(page.locator('article[id="1"] button[aria-label^="Shurūḥ"]')).toHaveCSS("opacity", "1");
  });

  test(`hadith Shurūḥ opens in place, filters authors and respects available languages at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:850});
    await page.goto("/bukhari/1/1");
    const button = page.locator('article[id="1"]').getByRole("button", {name:/Shurūḥ for Bukhari 1 /});
    await expect(button).toHaveText("7");
    await expect(button.locator("i.bi-book")).toHaveCount(1);
    await expect(button).toBeEnabled();
    expect(await button.evaluate(el => {
      const bar = el.closest(".reading-action-bar")!;
      const countStyle = (node: Element) => {
        const style = getComputedStyle(node.querySelector("span")!);
        const icon = getComputedStyle(node.querySelector("i")!);
        return [style.fontSize, style.fontWeight, style.color, icon.fontSize, icon.color, getComputedStyle(node).gap].join("|");
      };
      return el.previousElementSibling?.getAttribute("aria-label") === "View reflections" &&
        el.nextElementSibling?.classList.contains("hadith-detail-link") &&
        countStyle(el) === countStyle(el.previousElementSibling) &&
        countStyle(el) === countStyle(bar.querySelector('[title="Like"]')!);
    })).toBe(true);
    await button.evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
    const before = await button.evaluate(el => el.getBoundingClientRect().top);
    await button.click();
    const dialog = page.getByRole("dialog", {name:/Shurūḥ for Bukhari 1/});
    await checkSwitcherBackground(dialog);
    const picker = dialog.locator(".book-switch-summary");
    const columns = dialog.locator(".hadith-explanation-columns > div");
    await expect(columns).toHaveCount(width === 390 ? 1 : 2, {timeout:15000});
    if (width === 390) {
      await dialog.getByRole("button",{name:"Both"}).click();
      await expect(columns).toHaveCount(2);
    } else {
      await checkColumnControls(dialog.locator(".reminder-explanation"));
      await dialog.getByRole("button", {name:"Hide English"}).click();
      await expect(columns).toHaveCount(1);
      await expect(columns).toHaveAttribute("lang", "ar");
      await dialog.getByRole("button", {name:"Show English"}).click();
    }
    await expect(dialog.locator(".reminder-explanation-body.expanded")).toHaveCount(2);
    await picker.click();
    await expect(dialog.locator(".book-switch-item")).toHaveCount(7);
    await expect(dialog.locator(".book-switch-item").filter({hasText: /\b(?:EN|AR)\b|\(\d+\)$/})).toHaveCount(0);
    await dialog.getByRole("searchbox").fill("uthaymin");
    await dialog.getByRole("link",{name:/Ibn Uthaymin/}).click();
    await expect(dialog.locator("#note-sharh-85891")).toBeVisible({timeout:15000});
    await expect(columns).toHaveCount(1);
    await expect(columns).toHaveAttribute("lang","ar");
    await expect(dialog.getByRole("group",{name:"Commentary languages"})).toHaveCount(0);
    // Simulate content finishing above the passage while the dialog is open.
    await button.evaluate(el => el.closest("article")!.style.marginTop = "120px");
    await picker.click();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect.poll(async () => Math.abs(await button.evaluate(el => el.getBoundingClientRect().top) - before)).toBeLessThan(3);
  });
}

test("book, article and chapter use their own commentary sources", async ({page}) => {
  await page.goto("/riyad");
  await page.locator("h1 .shuruh-button").click({timeout:15000});
  const dialog = page.locator("dialog.shuruh-dialog");
  await expect(dialog.getByRole("link",{name:"Browse commentary"})).toHaveAttribute("href",/\?book=riyad$/);
  await expect(dialog.locator(".reminder-explanation")).toBeVisible({timeout:15000});
  await dialog.getByRole("button",{name:"Close",exact:true}).click();
  await page.goto("/riyad/introduction");
  await page.locator("#article-1 .shuruh-button").click();
  await dialog.locator(".book-switch-summary").click();
  await dialog.getByRole("link",{name:/Adnan Mukhtar/}).click();
  await expect(dialog.locator("#note-heading-sharh-3271")).toContainText("The Architecture");
  await expect(dialog.locator(".hadith-explanation-columns > div")).toHaveAttribute("lang","en");
  await page.keyboard.press("Escape");
  await page.goto("/riyad/0.01");
  await page.locator(".chapter-intro-toolbar button[data-action-count]").first().click();
  await expect(dialog.locator("#note-heading-sharh-1506")).toBeVisible();
  await expect(dialog.locator(".hadith-explanation-columns > div")).toHaveCount(2);
});
