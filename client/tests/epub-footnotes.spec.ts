import { expect, test, type Locator, type Page } from "@playwright/test";

test.use({viewport:{width:1290, height:970}});

async function openBook(page: Page, path: string, size: number) {
  await page.addInitScript(value => {
    sessionStorage.setItem("sunnah-seen", "1");
    localStorage.setItem("islamdb.epub.text-size", String(value));
  }, size);
  await page.goto("/epub/" + path, {waitUntil:"domcontentloaded"});
  await page.locator('.epub-spread[aria-busy="false"]').waitFor();
  await expect(page.getByRole("button", {name:"Book text size"})).toContainText(size + "%");
}

const fontSize = (text: Locator) => text.evaluate(el => parseFloat(getComputedStyle(el).fontSize));

for (const size of [70, 100, 150]) {
  test(`translation footnotes and previews stay at 80% of prose at ${size}% book size`, async ({page}) => {
    await openBook(page, "en-saheeh-intl?page=3", size);
    const passage = page.locator(".epub-subpassage").first();
    const expected = .8 * await fontSize(passage.locator(".epub-commentary p:has(.footnote-ref)"));
    expect(await fontSize(passage.locator("aside p"))).toBeCloseTo(expected, 2);
    await passage.locator(".footnote-ref").hover();
    const preview = page.getByRole("tooltip");
    await expect(preview).toContainText("Lord");
    expect(await fontSize(preview.locator("p"))).toBeCloseTo(expected, 2);
  });
}

test("hadith notes scale separately with the Arabic and English reports", async ({page}) => {
  await openBook(page, "riyad?page=4", 70);
  for (const lang of ["ar", "en"]) {
    const passage = page.locator(`.epub-entry > [lang="${lang}"]:has(aside)`).first();
    const note = passage.locator("aside p").first();
    expect(await fontSize(note)).toBeCloseTo(.8 * await fontSize(passage.locator(".epub-body p").first()), 2);
    await expect(note).toHaveCSS("font-family", lang === "ar" ? /^Kitab/ : /^Georgia/);
  }
});

test("Quran quotations in a hadith note keep the same typeface and size in its preview", async ({page}) => {
  await openBook(page, "bukhari?page=4322", 70);
  const note = page.locator(".epub-entry aside:has(.quran-ayah)").first();
  const quote = note.locator(".quran-ayah").first();
  await expect(quote).toHaveCSS("font-family", /^Hafs/);
  await page.locator(`a[href="#${await note.getAttribute("id")}"]`).first().hover();
  const preview = page.getByRole("tooltip").locator(".quran-ayah").first();
  await expect(preview).toHaveCSS("font-family", /^Hafs/);
  expect(await fontSize(preview)).toBeCloseTo(await fontSize(quote), 2);
});
