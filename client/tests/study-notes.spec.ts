import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

for (const [ref, tab, key, width] of [
  ["55:13", "rhetoric", "rhetoric_50456", 390],
  ["55:77", "grammar", "mujtaba_55_77", 390],
  ["70:20", "grammar", "mujtaba_70_20", 1120],
  ["86:15", "gharib", "gloss_86_15_6ff85c2c2490b930eb7c", 390],
  ["10:109", "abrogation", "abrogation_10_109", 1120],
] as const)
  test("Inline Ayah Study " + tab + " " + ref, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "editor", token: "fixture" }));
      localStorage.setItem("hadithdb_edit_mode", "1");
    });
    await page.route("**/api/v1/login/session", (r) =>
      r.fulfill({ json: { user: { uid: "editor", admin: true } } }),
    );
    await page.route("**/api/v1/account/admin-link", (r) => r.fulfill({ json: { href: "/admin" } }));
    let saved;
    await page.route("**/api/v1/admin/content/studyNote/*", async (r) => {
      saved = r.request().postDataJSON();
      await r.fulfill({ json: { saved: true, refreshPending: true, cacheTags: [] } });
    });
    await openMushafPage(page, "/quran:" + ref + "?tab=" + tab + "&entry=" + key);
    const section = page.locator('[data-study-entry="' + key + '"]').first();
    await section.getByRole("button", { name: "Edit section" }).click({ timeout: 10000 });
    const editor = section.locator(".irab-edit");
    if (tab === "rhetoric" || ref === "55:77") await expect(editor).toContainText("Shared across 31 ayat");
    await expect(editor.locator(".cm-content")).toHaveCount(1);
    if (tab === "abrogation") await expect(editor).not.toContainText("<span");
    if (tab === "grammar")
      await expect(section.locator("summary")).toContainText("من إعراب " + (ref === "55:77" ? "55:13" : "70:21"));
    if (tab === "grammar") await section.evaluate(el => el.scrollIntoView({block:"center",behavior:"instant"}));
    await (tab === "grammar" ? section : editor).screenshot({ path: info.outputPath(tab + ".png") });
    await editor.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.insertText(" تعديل");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(section).toContainText("تعديل");
    expect(saved).toMatchObject({ changes: [{ field: "content", value: expect.stringContaining("تعديل") }] });
  });
