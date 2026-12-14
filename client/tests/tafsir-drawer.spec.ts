import { expect, test } from "@playwright/test";
import type { TafsirRanges } from "../../shared/tafsir-order";

const book = "/quran/tafsir/easy-tajwid";
const passage = (ref: string) => book + "/quran:" + ref;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
});

test("Easy Tajwid's drawer and print choices follow its current commentary coverage", async ({ page, request }) => {
  const { ranges }: { ranges: TafsirRanges } = await (await request.get("/api/v1/pages" + book)).json();
  const chapters = Object.keys(ranges).map(Number).sort((a, b) => b - a);
  await page.goto(book);
  await expect(page.locator("#toc-details-toggle")).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Navigate Quran" }).click();
  const drawer = page.getByRole("dialog", { name: "Navigate Quran" });
  const links = drawer.getByRole("link");
  await expect(links).toHaveCount(chapters.length);
  expect(await links.evaluateAll(items => items.map(a => a.getAttribute("href"))))
    .toEqual(chapters.map(n => passage(n + ":" + ranges[n][0][0])));
  for (const tab of ["Manzil", "Juz", "Page"]) {
    await drawer.getByRole("tab", { name: tab }).click();
    await expect(links.first()).toHaveAttribute("href", passage("114:1"));
    for (const href of await links.evaluateAll(items => items.map(a => a.getAttribute("href")!))) {
      const [surah, ayah] = href.slice(passage("").length).split(":").map(Number);
      expect(ranges[surah]?.some(([start, end]) => start <= ayah && ayah <= end)).toBe(true);
    }
  }
  await drawer.getByRole("tab", { name: "Ayah" }).click();
  await expect(links).toHaveText(["1", "2", "3", "4", "5", "6"]);
  await drawer.getByRole("button", { name: /Select al-Falaq ayahs/ }).click();
  await expect(links).toHaveText(["1", "2", "3", "4", "5"]);
  await drawer.getByRole("link", { name: "3", exact: true }).click();
  await expect(page).toHaveURL(passage("113:3"));
  await page.locator(".book-print-dialog").first().waitFor({ state: "attached" });
  await page.locator("#tafsir-print-113-3").evaluate(button => button.click());
  const dialog = page.getByRole("dialog", { name: "Print book" });
  await dialog.getByLabel("Range").selectOption("chapters");
  const start = dialog.getByLabel("Start");
  await expect(start.locator("option")).toHaveText(chapters.map(n => new RegExp("^" + n + "\\.")));
  await expect(start.locator("option:checked")).toHaveText(/^113\./);
  await expect(dialog.getByLabel("End").locator("option").first()).toBeDisabled();
});

test("Easy Tajwid's surah heading opens the phone drawer at the current ayah", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto(passage("112:2"));
  await page.locator(".book-print-dialog").first().waitFor({ state: "attached" });
  await page.getByRole("button", { name: /Choose surah: al-Ikhl/ }).click();
  const drawer = page.getByRole("dialog", { name: "Navigate Quran" });
  await expect(drawer.getByRole("link").first()).toHaveAttribute("href", passage("114:1"));
  await expect(drawer.locator("a[aria-current]")).toHaveAttribute("href", passage("112:1"));
  await drawer.getByRole("tab", { name: "Ayah" }).click();
  await expect(drawer.getByRole("link")).toHaveText(["1", "2", "3", "4"]);
  await expect(drawer.locator(".quran-navigation-ayahs a[aria-current]")).toHaveAttribute("href", passage("112:2"));
});
