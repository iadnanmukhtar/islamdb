import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390, 1440]) {
  test(`attached Headings tracks the section and remains available at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:900});
    const nav = page.getByRole("navigation", {name:"Book navigation"});
    const summary = nav.locator("summary");
    const active = summary.locator(".chapter-headings-current");
    const opening = "How the Divine Revelation started to be revealed to the Messenger of Allah ﷺ";
    await page.goto("/bukhari/1/1");
    await expect(active).toHaveText(opening);
    await expect(active).toHaveAttribute("title", opening);
    if (width === 390) {
      await expect(active).toHaveCSS("text-overflow","ellipsis");
      expect(await active.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    }
    await expect(summary.getByText("Headings", {exact:true})).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.goto("/ibnhisham/1/1");
    const first = page.locator('[data-section-url="/ibnhisham/1/1"]');
    const next = page.locator('[data-section-url="/ibnhisham/1/2"]');
    const firstTitle = "The pure genealogy in sequence from Muhammad ﷺ to Adam";
    const nextTitle = "Ibn Hisham's method in this book";
    await expect(active).toHaveText(firstTitle);
    await first.locator(".hadith-record").last().evaluate(el => el.scrollIntoView({block:"end"}));
    await expect(next).toBeAttached();
    await next.evaluate(el => el.scrollIntoView());
    await expect(active).toHaveText(nextTitle);
    await expect(summary).toBeInViewport();
    await first.evaluate(el => el.scrollIntoView());
    await expect(active).toHaveText(firstTitle);
    await summary.click();
    await nav.locator('td[lang=ar] a[href="/ibnhisham/1/2"]').click();
    await expect(active).toHaveText(nextTitle);
    await page.goBack();
    await expect(active).toHaveText(firstTitle);
    await page.goForward();
    await expect(active).toHaveText(nextTitle);
  });
}

test("Headings follows nested titles within a section and opens a later page at its real fragment", async ({page}) => {
  await page.goto("/bukhari/65/2");
  const nav = page.getByRole("navigation", {name:"Book navigation"});
  const current = nav.locator(".chapter-headings-current");
  for (const id of [30179, 30181, 30182, 30181]) {
    const heading = page.locator("#heading-" + id);
    await heading.evaluate(el => el.scrollIntoView({block:"start"}));
    const rail = page.locator('.chapter-rail a[aria-current="location"]');
    await expect(rail).toHaveAttribute("href", new RegExp("#heading-" + id + "$"));
    await expect(current).toHaveText((await rail.innerText()).trim());
  }
  await nav.locator("summary").click();
  await page.locator("#heading-30205").evaluate(el => el.scrollIntoView());
  const row = nav.locator('tr[aria-current="location"]');
  await expect(row.locator("a").first()).toHaveAttribute("href", /#heading-30205$/);
  expect(await row.evaluate(el => {
    const bounds = el.getBoundingClientRect();
    const panel = el.closest(".chapter-headings-list")!.getBoundingClientRect();
    return bounds.top >= panel.top - 1 && bounds.bottom <= panel.bottom + 1;
  })).toBe(true);
  await expect(nav.locator('a[href$="#heading-30180"]')).toHaveCount(0);
  const destination = nav.locator('td:nth-child(2) a[href^="/bukhari/65/2?o=50#"]').last();
  const href = await destination.getAttribute("href");
  await destination.click();
  await expect(page).toHaveURL(url => url.pathname + url.search + url.hash === href);
  await expect(page.locator(new URL(page.url()).hash)).toBeInViewport();
  await expect(current).toHaveText((await page.locator('.chapter-rail a[aria-current="location"]').innerText()).trim());
});

test("flat chapters offer chapter destinations and numbered Hadith keeps its own navigation", async ({page}) => {
  await page.goto("/nawawi40/1");
  const nav = page.getByRole("navigation", {name:"Book navigation"});
  await expect(nav.locator(".chapter-headings-current")).toHaveText("Deeds are by Intentions");
  await nav.locator("summary").click();
  await nav.locator('td:nth-child(2) a[href="/nawawi40/2"]').click();
  await expect(page).toHaveURL(/\/nawawi40\/2$/);
  await expect(nav.locator(".chapter-headings-current")).not.toHaveText("Deeds are by Intentions");
  await page.goto("/bukhari:1");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const sections = page.getByRole("navigation", {name: "Hadith sections"});
  await expect(sections.locator("summary")).toHaveText("SectionsHadith");
  await sections.locator("summary").press("Enter");
  await expect(sections.locator('a[href="#grades"]')).toHaveText("Scholarly Grades");
  await expect(sections.locator('a[href="#comments"]')).toHaveText("Reflection");
  await sections.locator('a[href="#grades"]').click();
  await expect(sections.locator("details")).not.toHaveAttribute("open", "");
  await expect(sections.locator(".chapter-headings-current")).toHaveText("Scholarly Grades");
  await expect(page.locator("main.detail")).toBeVisible();
});

test("leaving the print dialog returns keyboard focus to Headings", async ({page}) => {
  await page.goto("/ibnhisham/1/1");
  await expect(page.locator("dialog.book-print-dialog")).toBeAttached();
  const nav = page.getByRole("navigation", {name:"Book navigation"});
  const summary = nav.locator("summary");
  await summary.press("Enter");
  await nav.getByRole("button", {name:"Print book"}).press("Enter");
  const dialog = page.getByRole("dialog", {name:"Print book"});
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", {name:"Cancel"}).click();
  await expect(dialog).toBeHidden();
  await expect(summary).toBeFocused();
});

test("a short report shows its linked final section without menu counts", async ({ page }) => {
  await page.goto("/ahmad:2331#grades");
  const nav = page.getByRole("navigation", {name: "Hadith sections"});
  await expect(nav.locator(".chapter-headings-current")).toHaveText("Scholarly Grades");
  await nav.locator("summary").click();
  await expect(nav.locator("tr[aria-current] a")).toHaveText("Scholarly Grades");
  await expect(nav.locator('a[href="#comments"]')).toHaveText("Reflection");
  await nav.locator('a[href="#comments"]').click();
  await expect(nav.locator(".chapter-headings-current")).toHaveText("Reflection");
  await page.goBack();
  await expect(nav.locator(".chapter-headings-current")).toHaveText("Scholarly Grades");
});

test("Quran Study lists subsections beneath their parent and preserves the selected work", async ({page}) => {
  for (const prefix of ["/quran", "/quran/en-saheeh-intl"]) {
    await page.goto(prefix + "/2/14");
    const rail = page.getByRole("navigation", {name:"Chapter headings"});
    const parent = rail.locator('a[aria-current="location"]');
    await expect(parent).toHaveAttribute("href", prefix + "/2/14");
    const children = parent.locator("xpath=following-sibling::a[position()<=2]");
    await expect(children).toHaveText([/Concealing Scripture/, /Righteousness is defined/]);
    await children.nth(1).click();
    await expect(rail.locator('a[aria-current="location"]')).toHaveAttribute("href", prefix + "/2/14/2");
    await expect(rail.locator('a[aria-current="location"]').locator("xpath=preceding-sibling::a[1]")).toHaveAttribute("href", prefix + "/2/14/1");
  }
});

test("contents rails share their title scale, link weight and text inset", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of ["/bukhari", "/quran", "/sharh/mukhtalif-ibnqutaybah", "/quran/tafsir/mokhtasar"]) {
    await page.goto(path);
    const rail = page.locator("main .book-heading-rail");
    const title = rail.getByRole("heading", { name: "Book contents" });
    const row = rail.locator('nav a:not([aria-current])').first();
    await expect(title).toHaveCSS("font-size", "20.16px");
    await expect(title).toHaveCSS("font-weight", "500");
    await expect(row).toHaveCSS("font-size", "14px");
    await expect(row).toHaveCSS("font-weight", "300");
    const titleLeft = (await title.boundingBox())!.x;
    if (path !== "/quran") await rail.locator(".ux-filter-trigger").click();
    const filterLeft = (await rail.getByRole("search").boundingBox())!.x;
    await page.keyboard.press("Escape");
    const textLeft = await row.evaluate(el =>
      el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingInlineStart));
    expect(Math.abs(titleLeft - textLeft)).toBeLessThan(1);
    expect(Math.abs(titleLeft - filterLeft)).toBeLessThan(1);
  }
});

for (const [path, level] of [["/riyad/0.01", 1], ["/bukhari/1/1", 2]] as const) {
  test(`inline introduction at level ${level} scales and collapses separately from reader controls`, async ({page}) => {
    await page.setViewportSize({width: level === 1 ? 1440 : 390, height: 900});
    await page.goto(path);
    const heading = page.locator(`[data-reading-level="${level}"]`).filter({has: page.locator(".chapter-intro-toolbar")}).first();
    const toggle = heading.locator(".chapter-intro-toolbar button[aria-expanded]");
    const label = level === 1 ? "chapter intro" : "section intro";
    await expect(toggle).toHaveAccessibleName("Hide " + label);
    await expect(heading.locator(".book-language-controls + .chapter-intro-toolbar")).toBeVisible();
    const intro = heading.locator(".chapter-introduction");
    const sizes = () => intro.locator("section").evaluateAll(nodes => nodes.map(node =>
      parseFloat(getComputedStyle(node.querySelector("p") || node).fontSize) /
      parseFloat(getComputedStyle(document.documentElement).fontSize)));
    await expect(intro).toBeVisible();
    for (const scale of [1, 1.2]) {
      await page.evaluate(value => document.documentElement.style.setProperty("--chapter-font-scale", String(value)), scale);
      const [en, ar] = await sizes();
      expect(en).toBeCloseTo(.75 * scale);
      expect(ar).toBeCloseTo(1.1 * scale);
    }
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAccessibleName("Show " + label);
    await expect(intro).toBeHidden();
    await expect(heading.locator(".book-language-controls")).toBeVisible();
    await expect(heading.locator("button[data-action-count]").first()).toBeVisible();
    await toggle.press("Enter");
    await expect(intro).toBeVisible();
  });
}

for (const book of ["bukhari", "history", "ibnhisham"]) {
  test(`${book} section titles match chapter typography in both languages`, async ({page}) => {
    await page.goto(`/${book}/1/1`);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    for (const width of [390, 1350]) {
      await page.setViewportSize({width, height:900});
      for (const lang of ["en", "ar"]) {
        const titles = page.locator(`.chapter-heading-title[lang="${lang}"]`);
        const metrics = (selector: string) => titles.locator(selector).evaluateAll(nodes => nodes.map(node => {
          const style = getComputedStyle(node);
          return [style.fontSize, style.fontWeight, style.lineHeight, style.fontFamily];
        }));
        const [chapter] = await metrics("h2");
        const sections = await metrics("h3, h3 span");
        expect(sections.length).toBeGreaterThan(0);
        for (const section of sections) expect(section).toEqual(chapter);
      }
    }
  });
}

for (const [path, selector] of [
  ["/bukhari:1", ".hadith-details .passage-heading > h2"],
  ["/history/1/1", ".hadith-record > h2"],
  ["/ibnhisham/1/1", ".hadith-record > h2"],
  ["/sharh/bukhari-ibnhajar/bukhari:1", ".sharh-commentary .content-markdown h2"],
] as const) {
  test(`${path} uses bilingual book typography for reader headings`, async ({page}) => {
    await page.goto(path);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    if (path.startsWith("/sharh/")) {
      // This commentary has English headings only. Exercise the Arabic renderer without altering the source.
      await page.locator(".sharh-commentary section[lang=ar] .content-markdown").first().evaluate(el => {
        const heading = document.createElement("h2");
        heading.textContent = "كتاب بدء الوحي";
        el.prepend(heading);
      });
    }
    for (const width of [390, 1280]) {
      await page.setViewportSize({width, height: 900});
      const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
      for (const lang of ["en", "ar"]) {
        const heading = page.locator(selector + ":lang(" + lang + ")").first();
        const metrics = await heading.evaluate(el => {
          const style = getComputedStyle(el);
          return [parseFloat(style.fontSize), parseFloat(style.lineHeight), Number(style.fontWeight)];
        });
        const size = rem * (lang === "ar" ? 1.28 : 1);
        expect(metrics[0]).toBeCloseTo(size, 2);
        expect(metrics[1]).toBeCloseTo(size * (lang === "ar" ? 1.52 : 1.32), 2);
        expect(metrics[2]).toBe(500);
      }
    }
  });
}
