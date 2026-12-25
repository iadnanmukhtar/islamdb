import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("direct invocation links hide standalone audio and mixed ranges start at the first numbered ayah", async ({ page }) => {
  const hero = page.locator(".quran-study-hero");
  const base = "/quran/en-saheeh-intl/quran:";
  for (const path of [base + "1:0", "/quran/translations/quran:1:0"]) {
    await page.goto(path);
    await expect(hero).toBeVisible();
    await expect(hero.getByRole("button", { name: "Play selected ayah" })).toHaveCount(0);
    await expect(hero.getByRole("tab", { name: "Qiraat" })).toHaveCount(0);
    await expect(hero.getByRole("link", { name: "Next ayah" })).toHaveAttribute("href", /quran:1:1$/);
  }
  await page.goto(base + "1:1");
  await expect(hero.getByRole("button", { name: "Play selected ayah" })).toBeVisible();
  await expect(hero.getByRole("tab", { name: "Qiraat" })).toBeVisible();
  await page.route("**/quran-audio/passage?**", r => r.fulfill({ json: { audio: [] } }));
  await page.goto(base + "1:0-1");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  const requested = page.waitForRequest("**/quran-audio/passage?**", { timeout: 5000 });
  await hero.getByRole("button", { name: "Play selected passage" }).click();
  const params = new URL((await requested).url()).searchParams;
  expect([params.get("from"), params.get("to")]).toEqual(["1", "1"]);
});

test("translation contents keep subsection links in the same order as Study", async ({ page }) => {
  const base = "/quran/en-saheeh-intl";
  await page.goto(base + "?toc=surahs");
  await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
  for (const [surah, passage] of [[2, 10], [10, 2]]) {
    await page.getByRole("button", { name: "Show sections for Surah " + surah, exact: true }).click();
    const path = base + "/" + surah + "/" + passage + "/";
    const links = page.locator('#toc-surahs .toc-subsection-row td:nth-child(2) a[href^="' + path + '"]');
    await expect(links.first()).toBeVisible();
    const hrefs = await links.evaluateAll(list => list.map(link => link.getAttribute("href")));
    expect(hrefs.length).toBeGreaterThanOrEqual(3);
    expect(hrefs).toEqual(hrefs.map((_, i) => path + (i + 1)));
  }
});

test("Mushaf links to the exact H2 and H3 starting on a page", async ({ page }) => {
  await openMushafPage(page, "/quran/page/2");
  const notes = page.getByRole("navigation", { name: "Passages on page 2", exact: true });
  await expect(notes.locator('a[href="/quran/2/1"]')).toBeVisible();
  const subsection = notes.locator('a[href="/quran/2/1/1"]');
  await subsection.click();
  await expect(page).toHaveURL(/\/quran\/2\/1\/1$/);
  await expect(page.locator("main.quran-study-layout")).toBeVisible();
});

test("Juz navigation resolves the opening ayah for Tafsir and its containing passage for Study", async ({ request }) => {
  const pages = "/api/v1/pages/quran/";
  const tafsir = await request.get(pages + "tafsir/mokhtasar/juz/2");
  expect(await tafsir.json()).toMatchObject({ start: 142, canonicalHref: "/quran/tafsir/mokhtasar/quran:2:142" });
  const study = await request.get(pages + "en-saheeh-intl/juz/2");
  expect(await study.json()).toMatchObject({ canonicalHref: "/quran/en-saheeh-intl/2/10" });
  for (const [mode, book, href] of [
    ["tafsir", "mokhtasar", "/quran/tafsir/mokhtasar/quran:2:142"],
    ["study", "en-saheeh-intl", "/quran/en-saheeh-intl/2/10"],
  ]) {
    const jump = await request.get("/quran/navigate", {
      params: { mode, book, ref: "2:142", destination: "passage" }, maxRedirects: 0,
    });
    expect(jump.headers().location).toBe(href);
  }
});
