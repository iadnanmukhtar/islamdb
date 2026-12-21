import { expect, test, type Page } from "@playwright/test";

async function editMode(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "editor", token: "fixture", admin: true }));
    localStorage.setItem("hadithdb_edit_mode", "1");
  });
  await page.route("**/api/v1/**", route => {
    const headers = route.request().headers();
    delete headers.authorization;
    delete headers["x-islamdb-reader-fresh"];
    return route.continue({ headers });
  });
  await page.route("**/api/v1/login/session", r => r.fulfill({ json: { user: { uid: "editor", admin: true } } }));
  await page.route("**/api/v1/account/admin-link", r => r.fulfill({ json: { href: "/admin" } }));
}

for (const modal of [false, true]) {
  test("edit a single dictionary form in the " + (modal ? "lookup" : "page"), async ({ page }) => {
    await editMode(page);
    await page.setViewportSize({ width: modal ? 390 : 1260, height: 880 });
    const word = modal ? "وهن" : "استغنى";
    const path = "/quran/dictionary/" + encodeURIComponent(word) + (modal ? "/verb" : "");
    const resource = "/api/v1/reader" + path;
    const data = await (await page.request.get(resource)).json();
    const row = data.items[0];
    const form = row.forms[1];
    const field = form.word + ":meaning:0";
    const original = form.meaning[0];
    const value = "نص اختبار خاص بالنموذج";
    await page.route("**" + resource, route => route.fulfill({ json: data }));
    let writes = 0;
    await page.route("**/api/v1/admin/content/**", async route => {
      const req = route.request();
      expect(decodeURIComponent(new URL(req.url()).pathname))
        .toBe("/api/v1/admin/content/dictionary/" + word + (modal ? ":verb" : ""));
      if (req.method() === "GET")
        return route.fulfill({ json: { fields: { [field]: form.meaning[0], gloss_en: row.gloss } } });
      expect(req.method()).toBe("PATCH");
      expect(req.postDataJSON()).toEqual({ changes: [{ field, original, value }] });
      if (++writes === 1) return route.fulfill({ status: 409, json: { error: "Concurrent edit" } });
      form.meaning[0] = value;
      return route.fulfill({ json: { saved: true, cacheTags: ["reader:dictionary"] } });
    });
    await page.goto(modal ? "/quran:19:4" : path);
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    if (modal) await page.locator('.quran-study-hero [data-dictionary-word="وهن"]').first().press("Enter");
    const root = page.locator(modal ? ".dictionary-modal[open]" : ".dictionary-page");
    const section = root.locator(modal ? "#lookup-meaning" : "#dictionary-meaning");
    const pencil = section.getByRole("button", { name: "Edit meaning 1 for " + form.word, exact: true });
    await expect(root.locator(".dictionary-corpus .inline-source, .dictionary-facts .inline-source")).toHaveCount(0);
    await pencil.click();
    const editor = section.getByRole("textbox");
    await expect(editor).toBeFocused();
    await expect(editor).toContainText(original.slice(0, 14));
    await editor.press("ControlOrMeta+a");
    await editor.press("Backspace");
    await page.keyboard.insertText(value);
    const save = section.getByRole("button", { name: "Save", exact: true });
    await save.click();
    await expect(section.getByRole("alert")).toHaveText("Concurrent edit");
    await expect(editor).toContainText(value);
    await save.click();
    await expect(section).toContainText(value, {timeout: 15000});
    await expect(section).toContainText(row.forms[0].meaning[0].slice(0, 14));
    await pencil.click();
    await expect(editor).toContainText(value);
    await section.getByRole("button", {name:"Cancel", exact:true}).click();
    await root.getByRole("button", { name: "Edit English gloss" }).click();
    await expect(root.getByRole("textbox", { name: "Edit English gloss" })).toHaveText(row.gloss);
    await root.getByRole("button", {name:"Cancel", exact:true}).click();
    expect(writes).toBe(2);
    if (modal) await expect(page).toHaveURL(/\/quran:19:4$/);
  });
}

test("dictionary visitors see no editing tools", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/quran/dictionary/استغنى");
  await expect(page.locator("#dictionary-meaning")).toBeVisible();
  await expect(page.locator(".dictionary-layout .inline-source")).toHaveCount(0);
});
