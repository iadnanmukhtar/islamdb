import { expect, test } from "@playwright/test";
import { openMushafPage } from "./page-turn";

for (const view of ["Study", "Translations", "Mushaf", "Spread"]) {
  test("Admin edits one Qira’at note inline in " + view, async ({ page }, info) => {
    const word = view === "Study" || view === "Translations";
    const narrow = view === "Translations" || view === "Mushaf";
    await page.setViewportSize({ width: narrow ? 390 : 1280, height: 900 });
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "editor", token: "fixture", admin: true }));
      localStorage.setItem("hadithdb_edit_mode", "1");
    });
    // Read public data without sending the simulated editor token to the API.
    await page.route("**/api/v1/**", route => {
      const headers = route.request().headers();
      delete headers.authorization;
      delete headers["x-islamdb-reader-fresh"];
      return route.continue({ headers });
    });
    await page.route("**/api/v1/login/session", r =>
      r.fulfill({ json: { user: { uid: "editor", admin: true } } }));
    await page.route("**/api/v1/account/admin-link", r => r.fulfill({ json: { href: "/admin" } }));
    const resource = "/api/v1/reader/quran/" + (word ? "qiraat/2/44/44" : "mushaf-qiraat/3");
    const response = await page.request.get(resource);
    expect(response.ok()).toBe(true);
    const data = await response.json();
    const note = word ? data.items[1] : data;
    delete note.markdown;
    const original = word ? note.sections[0].lines.join("\n") : [...note.farsh, ...note.usul]
      .map(line => line === "من الأصول" ? "**من الأصول**" : line).join("\n\n");
    const id = word ? "2:44:5" : "page:3";
    await page.route("**" + resource, route => route.fulfill({ json: data }));
    let writes = 0;
    await page.route("**/api/v1/admin/content/**", async route => {
      const req = route.request();
      expect(new URL(req.url()).pathname).toBe("/api/v1/admin/content/qiraat/" + id);
      if (req.method() === "GET") return route.fulfill({ json: { fields: { note: note.markdown ?? original } } });
      expect(req.method()).toBe("PATCH");
      expect(req.postDataJSON()).toEqual({ changes: [{ field: "note", original, value: "**قراءة** جديدة" }] });
      if (++writes === 1) return route.fulfill({ status: 409, json: { error: "Concurrent edit" } });
      note.markdown = "**قراءة** جديدة";
      return route.fulfill({ json: { saved: true, cacheTags: ["qiraat:" + (word ? "2:44" : id)] } });
    });
    if (word) {
      await page.goto(view === "Study" ? "/quran:2:44" : "/quran/translations/quran:2:44");
      await page.getByRole("tab", { name: "Qiraat Rules" }).first().click();
      await page.locator(".ayah-qiraat button.btn").nth(1).click();
    } else {
      await openMushafPage(page, "/quran/page/3");
      if (view === "Spread") await page.getByLabel("Open full-screen book").first().click();
      const reader = page.locator(view === "Spread" ? ".quran-mushaf-book" : ".quran-mushaf-stream");
      await reader.getByRole("button", { name: "10 Qira’at notes for page 3", exact: true }).click();
    }
    const root = page.locator(word ? ".ayah-qiraat" : ".mushaf-qiraat-text").first();
    const pencil = root.getByRole("button", { name: /^Edit Qira’at/ });
    await pencil.click();
    const editor = root.getByRole("textbox");
    await expect(editor).toBeFocused();
    await expect(editor).toContainText(original.slice(0, 14));
    if (word) await root.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.screenshot({ path: info.outputPath("editing.png") });
    await editor.press("ControlOrMeta+a");
    await editor.press("Backspace");
    await page.keyboard.insertText("**قراءة** جديدة");
    const save = root.getByRole("button", { name: "Save", exact: true });
    await save.click();
    await expect(root.getByRole("alert")).toHaveText("Concurrent edit");
    await expect(editor).toContainText("جديدة");
    await save.click();
    await expect(root.locator(".prose strong")).toHaveText("قراءة", { timeout: 15000 });
    await pencil.click();
    await expect(editor).toContainText("جديدة");
    await root.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(editor).toHaveCount(0);
    expect(writes).toBe(2);
    if (word) {
      await root.locator("button.btn").first().click();
      await expect(root).not.toContainText("جديدة");
    } else await expect(root).toContainText(data.meta.author);
  });
}

test("Public readers see formatted edits without editor access", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  const markdown = "**قراءة** جديدة\n\n- مثال";
  await page.route("**/reader/quran/qiraat/2/44/44", route => route.fulfill({
    json: { items: [{ ayah: 44, position: 5, word: "أَنفُسَكُمْ", sections: [], markdown }] },
  }));
  await page.route("**/reader/quran/mushaf-qiraat/3", route => route.fulfill({
    json: { meta: { title: "القراءات", author: "المؤلف" }, sourcePage: 11, farsh: [], usul: [], markdown },
  }));
  for (const word of [true, false]) {
    if (word) {
      await page.goto("/quran:2:44");
      await page.getByRole("tab", { name: "Qiraat Rules" }).first().click();
    } else {
      await openMushafPage(page, "/quran/page/3");
      await page.getByRole("button", { name: "10 Qira’at notes for page 3", exact: true }).first().click();
    }
    const root = page.locator(word ? ".ayah-qiraat" : ".mushaf-qiraat-text").first();
    await expect(root.locator(".prose strong")).toHaveText("قراءة");
    await expect(root.locator(".prose li")).toHaveText("مثال");
    await expect(root.locator(".inline-source, a")).toHaveCount(0);
  }
});
