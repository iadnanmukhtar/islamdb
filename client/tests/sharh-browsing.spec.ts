import { expect, test } from "@playwright/test";

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

for (const width of [390,1440]) {
  test(`Sharḥ introduction articles at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:850});
    const base = "/sharh/sharh-hisn";
    await page.goto(base);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    const intro = page.locator('#toc tr:has(button[aria-label$="sections for Introduction"])');
    const toggle = intro.getByRole("button");
    await expect(intro).toContainText("Introduction");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    const links = page.locator('#toc td[lang=en] a[href*="/introduction/"]');
    await expect(links).toHaveCount(11);
    await toggle.click();
    await expect(links).toHaveCount(0);
    await page.getByRole("button", { name: "Search chapters and sections" }).click();
    await page.locator('input[aria-label="Search chapters and sections"]:visible').fill("فوائد الذكر");
    await expect(links).toHaveCount(1);
    await links.click();
    await expect(page).toHaveURL(base + "/introduction/3");
    await expect(page.locator('article[id^="article-"]')).toHaveCount(1);
    await expect(page.locator("#article-3 h2").first()).toBeInViewport();
    await page.reload();
    await expect(page.locator("#article-3 h2").first()).toBeInViewport();
    await expect(page.locator("[data-reader-next]")).toHaveAttribute("href", base + "/introduction/4");
  });

  test(`Sharḥ source switching, heading breadcrumbs and history at ${width}px`,async ({page}) => {
    await page.setViewportSize({width,height:850});
    await page.goto("/sharh/mukhtar");
    const sources = page.getByRole("navigation",{name:"Referenced hadith book"});
    await sources.getByText("al-Adab al-Mufrad").click();
    await expect(sources.locator("[aria-current]")).toHaveText("al-Adab al-Mufrad");
    await page.goBack();
    await expect(sources.locator("[aria-current]")).toHaveAttribute("href", "/sharh/mukhtar?book=riyad");
    await page.getByRole("button", { name: "Search chapters and sections" }).click();
    const search = page.locator('input[aria-label="Search chapters and sections"]:visible');
    await search.fill("nonexistent");
    await expect(page.getByText("No matching chapters or sections.")).toBeVisible();
    await search.fill("S0.1");
    const row = page.locator("#toc-section-166738");
    await row.getByText("Introduction",{exact:true}).click();
    await expect(page.locator("#note-heading-sharh-3271")).toBeVisible();
    await expect(page.locator(".passage-parallel")).toHaveCount(0);
    await page.goBack();
    await expect(search).toHaveValue("S0.1");
    await expect(row).toBeVisible();
    await search.press("Escape");
    await expect(page.getByRole("button", { name: "Search chapters and sections" })).toBeFocused();
    await expect(page).toHaveURL("/sharh/mukhtar");
    await page.goForward();
    await page.locator('a[href$="#toc-section-166738"]').first().click();
    await expect(row).toBeVisible();
    await expect(page.locator(".toc-expand-btn")).toHaveAttribute("aria-expanded","true");
    await page.goto("/sharh/dorar-s?book=ahmad");
    await expect(page.locator("tr.chapter")).toContainText("C5.10");
    await expect(page.locator("tr.chapter .toc-expand-btn")).toHaveCount(0);
    await expect(page.locator("tr.chapter a").first()).toHaveAttribute("href","/sharh/dorar-s/ahmad:3788");
  });
}
test("Scroll continues from a heading to its next numbered explanation and updates the reading URL",async ({page}) => {
  await page.goto("/sharh/mukhtar/heading/3271");
  const first = page.locator('[data-passage-url="/sharh/mukhtar/heading/3271"]');
  await expect(first).toBeVisible();
  await first.locator("article").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0,document.documentElement.scrollHeight));
  const next = page.locator('[data-passage-url="/sharh/mukhtar/adab:1"]');
  await expect(next).toBeAttached({timeout:15000});
  await next.evaluate(node => node.scrollIntoView({block:"start",behavior:"instant"}));
  await expect(page).toHaveURL(/\/adab:1$/);
  await first.locator("summary").first().scrollIntoViewIfNeeded();
  await expect(page).toHaveURL(/\/heading\/3271$/);
});

test("Contents distinguishes a work without sources from a source without passages", async ({page,request}) => {
  const outline = await (await request.get("/api/v1/reader/sharh/mukhtar/outline")).json();
  for (const source of [undefined,outline.source]) {
    await page.goto("/books?sharh");
    await page.route("**/api/v1/reader/sharh/mukhtar/outline",route => route.fulfill({json:{
      ...outline,source,coveredBooks:source ? [source] : [],chapters:[],
    }}),{times:1});
    await page.locator('a[href="/sharh/mukhtar"]').first().click();
    await expect(page.getByRole("status").filter({hasText:source
      ? "No linked commentary passages for this book." : "No linked books yet."})).toBeVisible();
    await expect(page.locator("main .ux-primary-action")).toHaveCount(0);
  }
});

for (const width of [390, 1440]) {
  test(`Bukhari 1 shares its source headings and exposes the embedded report at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 850});
    const headingStyle = () => page.locator(".chapter-heading-title h3").first().evaluate(el => {
      const style = getComputedStyle(el);
      return [el.textContent?.trim(), style.fontSize, style.lineHeight, style.color];
    });
    await page.goto("/bukhari/1/1");
    const sourceHeading = await headingStyle();
    await page.goto("/sharh/bukhari-ibnhajar/bukhari:1");
    expect(await headingStyle()).toEqual(sourceHeading);
    const menu = page.getByRole("navigation", {name:"Book navigation"});
    await menu.locator("summary").click();
    await expect(menu.locator("tr[aria-current] a").first()).toHaveAttribute("href","/bukhari/1/1");
    await expect(menu.locator("tr")).toHaveCount(6);
    await menu.locator("summary").press("Escape");
    await expect(page.getByRole("button",{name:"Previous page",exact:true}).first()).toBeDisabled();
    await expect(page.getByRole("link",{name:"Next page",exact:true}).first()).toHaveAttribute("href","/sharh/bukhari-ibnhajar/bukhari:2");
    await page.locator(".passage-parallel summary").first().click();
    const source = page.locator(".passage-parallel").first();
    await expect(source.locator(".hadith-grade")).toHaveText(["Agreed Upon (Bukhārī)","متفق عليه (البخاري)"]);
    await expect(source.locator(".hadith-classification")).toHaveCount(0);
    await page.goto("/sharh/mukhtar/heading/3271");
    await menu.locator("summary").click();
    const links = menu.locator("tr[aria-current] a");
    await expect(links).toHaveCount(2);
    for (const link of await links.all()) await expect(link).toHaveAttribute("href","/riyad/0/1");
  });
}

for (const width of [390, 1440]) {
  test(`Ibn Qutaybah contents actions and adjacent works at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 850});
    const work = "/sharh/mukhtalif-ibnqutaybah";
    await page.goto(work);
    const collections = page.getByRole("navigation", {name: "Book collections"});
    if (width < 992) await expect(collections.locator("summary")).toContainText("Sharḥ");
    else await expect(collections.locator(":scope > a[aria-current=page]")).toHaveText("Sharḥ");

    const details = page.getByRole("button", {name: "Book details"});
    const read = page.getByRole("link", {name: "Read commentary on Bukhari"});
    await expect(read).toHaveAttribute("href", work + "/bukhari:116");
    const disclosure = (await details.boundingBox())!;
    const action = (await read.boundingBox())!;
    if (width === 390) expect(disclosure.y).toBeGreaterThanOrEqual(action.y + action.height);
    else expect(disclosure.x + disclosure.width).toBeLessThanOrEqual(action.x);
    await details.click();
    await expect(page.locator("#book-details")).toContainText("276 AH");
    const metadata = (await page.locator("#book-details").boundingBox())!;
    expect(metadata.y).toBeGreaterThanOrEqual(action.y + action.height);
    await details.click();

    const next = page.getByRole("link", {name: "Next page", exact: true});
    await next.click();
    await expect(page).toHaveURL(/\/sharh\/mushkil-tahawi$/);
    await page.getByRole("link", {name: "Previous page", exact: true}).click();
    await expect(page).toHaveURL(new RegExp(work + "$"));
    await read.click();
    await expect(page).toHaveURL(new RegExp(work + "/bukhari:116$"));
    await page.goBack();
    await expect(read).toBeVisible();
  });
}

for (const width of [390, 1440]) {
  test(`Sharḥ uses the Tafsir commentary layout below the collapsed hadith at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 850});
    const layout = (selector: string) => page.locator(selector).first().evaluate(article => {
      const columns = article.querySelector(".hadith-explanation-columns")!;
      return {
        padding: getComputedStyle(article).padding,
        sideBorder: getComputedStyle(article).borderInlineStartWidth,
        columns: getComputedStyle(columns).gridTemplateColumns.split(" ").length,
        gap: getComputedStyle(columns).gap,
        fonts: [...columns.querySelectorAll(".prose")].map(body => getComputedStyle(body).font),
      };
    });
    await page.goto("/quran/tafsir/mokhtasar/quran:2:143");
    const tafsir = await layout(".tafsir-commentary");
    await page.goto("/sharh/mushkil-tahawi/bukhari:7");
    expect(await layout(".sharh-commentary")).toEqual(tafsir);
    await expect(page.locator(".sharh-commentary > header")).toHaveCount(0);
    await expect(page.locator("details.passage-parallel:not([open]) + .sharh-commentary").first()).toBeVisible();
  });
}
