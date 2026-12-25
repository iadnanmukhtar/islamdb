import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

async function contents(page: Page, book?: string) {
  if (book) {
    await page.goto("/epub/" + book, {waitUntil:"domcontentloaded"});
    await page.locator('.epub-spread[aria-busy="false"]').waitFor({timeout:25000});
    await page.evaluate(() => document.fonts.ready);
  }
  await page.getByRole("button", {name:"Contents", exact:true}).click();
  const drawer = page.getByRole("dialog", {name:"Contents"});
  await expect(drawer).toBeVisible();
  return drawer;
}

test("the mobile outline folds at both levels and opens the selected Quran subpassage", async ({page}) => {
  await page.setViewportSize({width:390, height:844});
  const drawer = await contents(page, "en-saheeh-intl?page=10");
  const chapter = "2. al-Baqarah";
  const passage = "Guidance for the mindful and warning to disbelievers";
  const warning = "2:6–7 Warnings fail when defiance seals hearts";
  const button = (name: string) => drawer.getByRole("button", {name, exact:true});
  await expect(button("2:1–7 " + passage)).toBeVisible();
  await expect(button("2:1–5 Scripture guides those who heed the unseen")).toHaveAttribute("aria-current", "location");
  await button("Collapse " + chapter).click();
  await expect(button("Expand " + chapter)).toHaveAttribute("aria-expanded", "false");
  await expect(button("2:1–7 " + passage)).toHaveCount(0);
  await button("Expand " + chapter).click();
  await button("Collapse " + passage).click();
  await expect(button(warning)).toHaveCount(0);
  await expect(button("Expand " + passage)).toHaveAttribute("aria-expanded", "false");
  await button("Expand " + passage).click();
  await expect(button("Collapse " + passage)).toHaveAttribute("aria-expanded", "true");
  await expect(drawer.locator('li[data-level="3"] [aria-expanded]')).toHaveCount(0);
  await expect(page).toHaveURL(/page=10$/);
  const heading = page.locator(".epub-subpassage h4").filter({hasText:warning});
  await expect(heading).not.toBeInViewport();
  await button(warning).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/page=15$/);
  await expect(heading).toBeInViewport({ratio:.95});
  await expect(page.locator(".epub-folio a")).toHaveText("2:1–7");
  await contents(page);
  await expect(button(warning)).toHaveAttribute("aria-current", "location");
});

test("History shows five chapters across all files and opens a subsection in a later file", async ({page}) => {
  const drawer = await contents(page, "history");
  await expect(drawer.locator(".epub-chapter")).toHaveCount(6); // Plus book details.
  await drawer.getByRole("button", {name:/^Expand The beginning of creation/}).click();
  await drawer.getByRole("button", {name:"Expand Creation of the heavens and the earth", exact:true}).click();
  const subsection = drawer.getByRole("button", {name:"Creation of the earth", exact:true});
  await subsection.click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/page=10$/);
  await expect(page.locator(".epub-folio a").first()).toHaveText("§ 9");
  await contents(page);
  await expect(subsection).toHaveAttribute("aria-current", "location");
});

test("Bukhari opens at the active heading and follows a subsection within its tafsir chapter", async ({page}) => {
  const drawer = await contents(page, "bukhari?page=4273");
  await expect(drawer.getByRole("button", {name:"Collapse Tafsir (Quranic Exegesis)"})).toHaveAttribute("aria-expanded", "true");
  await expect(drawer.getByRole("button", {name:"Collapse Surat al-Fatiha (The Opening)"})).toHaveAttribute("aria-expanded", "true");
  const current = drawer.locator('[aria-current="location"]');
  await expect(current).toContainText("What has been said about");
  await expect(current).toBeInViewport();
  await drawer.getByRole("button", {name:/those who earned Your Anger/}).click();
  await expect(drawer).toBeHidden();
  await expect(page.locator(".epub-folio a").first()).toHaveText(/Bukhari 4475$/);
});

test("sharh lists only source sections with explanations and opens the matching printed page", async ({page}) => {
  const drawer = await contents(page, "arbain-ibndaqiq?page=3");
  const section = drawer.getByRole("button", {name:/^From the Signs of Perfection of Faith/});
  await expect(section).toBeVisible();
  await expect(drawer.locator('li[data-level="3"]')).toHaveCount(0);
  await section.click();
  await expect(page).toHaveURL(/page=14$/);
  await expect(page.locator(".epub-folio a").first()).toHaveText("p. 63");
});

test("Sharh Hisn continues from its introduction into the first Hisn chapter", async ({page}) => {
  const drawer = await contents(page, "sharh-hisn?page=12");
  await expect(drawer.locator(".epub-chapter")).toHaveCount(24); // Details, introduction and 22 chapters.
  await expect(drawer.locator('[aria-current="location"]')).toHaveText("11. The Virtue of Remembering Allah");
  await drawer.getByRole("button", {name:"Expand Waking and dressing"}).click();
  await drawer.getByRole("button", {name:"Waking up", exact:true}).click();
  await expect(page).toHaveURL(/page=13$/);
  const folio = page.locator(".epub-folio a").first();
  await expect(folio).toHaveText("p. 56");
  await expect(folio).toHaveAttribute("href", "/sharh/sharh-hisn/bukhari:6314");
  await contents(page);
  await expect(drawer.locator('[aria-current="location"]')).toHaveText("Waking up");
});

test("tafsir subsection links preserve the commentator's own ayah range", async ({page}) => {
  const drawer = await contents(page, "iji?page=3");
  await drawer.getByRole("button", {name:/^Expand False faith and the darkness/}).click();
  await drawer.getByRole("button", {name:/^2:17–20 Parables of hypocrites/}).click();
  await expect(page).toHaveURL(/page=4$/);
  await expect(page.locator(".epub-folio a").first()).toHaveText("2:8–20");
  await contents(page);
  await expect(drawer.locator('[aria-current="location"]')).toContainText("2:17–20");
});

for (const [book, title, width] of [
  ["hisn", "2. The Virtue of Remembering Allah", 1440],
  ["sharh-hisn", "2. Commentator’s Introduction", 390],
] as const) {
  test(`${book} EPUB groups article links under Introduction`, async ({page}) => {
    await page.setViewportSize({width, height:850});
    const drawer = await contents(page, book);
    await drawer.getByRole("button", {name:"Expand Introduction", exact:true}).click();
    await drawer.getByRole("button", {name:title, exact:true}).click();
    const article = page.locator(".epub-spread a").filter({hasText:title}).first();
    await expect(article).toBeVisible();
    await expect(article).toHaveAttribute("href", (book === "hisn" ? "/hisn" : "/sharh/sharh-hisn") + "/introduction/2");
  });
}
