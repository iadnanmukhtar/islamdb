import { test, expect } from "@playwright/test";

test("search all notes, jump and replace across the full list", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/notebook?title=Journal");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("A gratitudeXYZ draft");
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("islamdb");
      request.onsuccess = () => {
        const tx = request.result.transaction("notes", "readwrite");
        for (let i = 1; i <= 1000; i++)
          tx.objectStore("notes").put({
            owner: "device",
            source_key: "general:search" + String(i).padStart(4, "0"),
            title: "Study journal " + i,
            tags: [],
            version: 1,
            markdown: "---\nlabel: gratitudeXYZ\n---\nReflection " + i + " on gratitudeXYZ",
          });
        tx.oncomplete = () => {
          request.result.close();
          resolve();
        };
        tx.onabort = () => reject(tx.error);
      };
    });
  });
  await editor.press("ControlOrMeta+f");
  const dialog = page.getByRole("dialog", { name: "Find and replace" });
  const all = dialog.getByLabel("All notes");
  const find = dialog.getByRole("textbox", { name: "Find", exact: true });
  const status = dialog.getByRole("status");
  await find.fill("gratitudeXYZ");
  await expect(all).not.toBeChecked();
  await all.check();
  await expect(status).toHaveText("1 of 1001 matches in 1001 notes");
  const rows = dialog.locator(".notebook-find-results button");
  await expect(rows.last()).not.toBeInViewport();
  await find.press("Shift+Enter");
  await expect(rows.last()).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Find", exact: true })).toBeInViewport();
  await dialog.getByRole("button", { name: "Find", exact: true }).click();
  await expect(editor).toContainText("Reflection 1000");
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.toString()))
    .toBe("gratitudeXYZ");
  await editor.press("ControlOrMeta+f");
  await expect(all).not.toBeChecked();
  await all.check();
  await expect(rows).toHaveCount(1001);
  await rows.nth(5).click();
  await dialog.getByRole("tab", { name: "Replace" }).click();
  await dialog.getByLabel("Replace with").fill("$1");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(rows.nth(5).locator("mark")).toHaveText("gratitudeXYZ");
  await dialog.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(status).toContainText("of 1000 matches in 1000 notes");
  const bulk = dialog.getByRole("button", { name: "Replace all (1000)" });
  page.once("dialog", (d) => d.dismiss());
  await bulk.click();
  await expect(bulk).toBeEnabled();
  page.once("dialog", async (d) => {
    expect(d.message()).toContain("1000 matches in 1000 notes");
    await d.accept();
  });
  await bulk.click();
  await expect(status).toHaveText("Replaced 1000 matches in 1000 notes.");
  await expect(editor).toContainText("Reflection 1000 on $1");
  await find.fill("$1");
  await expect(rows).toHaveCount(1001);
  await all.uncheck();
  await all.check();
  await expect(rows).toHaveCount(1001);
  await find.fill("gratitudeXYZ");
  await expect(status).toHaveText("No matches");
});

test("signed-in search includes uncached notes and syncs only reviewed body changes", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    localStorage.setItem("islamdb-session", JSON.stringify({ uid: "fixture", token: "fixture" }));
  });
  const notes = ["first", "second", "third"].map((title, i) => ({
    title,
    source_key: "item:" + (20 + i),
    version: 1,
    source_url: "/notebook",
    tags: [],
    markdown: "---\ntitle: draft\n---\r\n" + (i === 1 ? "draft DRAFT" : "source"),
  }));
  await page.route("**/api/v1/login/session", (r) =>
    r.fulfill({ json: { user: { uid: "fixture" } } }),
  );
  await page.route("**/api/v1/notebook/cards", (r) =>
    r.fulfill({ json: { notes, keys: notes.map((n) => n.source_key) } }),
  );
  const writes: string[] = [];
  await page.route("**/api/v1/study/notes**", (r) => {
    const data = r.request().method() === "PUT" ? r.request().postDataJSON() : null;
    const note = notes.find((n) => n.source_key === data?.source_key) || notes[0];
    if (data) {
      writes.push(data.source_key);
      note.markdown = data.markdown;
      note.version++;
    }
    return r.fulfill({ json: { note } });
  });
  await page.goto("/notebook?note_source=item%3A20");
  await page.getByLabel("Live Markdown note").press("ControlOrMeta+f");
  const d = page.getByRole("dialog", { name: "Find and replace" });
  await d.getByLabel("All notes").check();
  await d.getByRole("textbox", { name: "Find", exact: true }).fill("draft");
  await expect(d.getByRole("status")).toHaveText("1 of 2 matches in 1 note");
  await d.getByLabel("Match case").check();
  await expect(d.getByRole("status")).toHaveText("1 of 1 match in 1 note");
  await d.getByLabel("Match case").uncheck();
  await d.getByRole("tab", { name: "Replace" }).click();
  await d.getByLabel("Replace with").fill("final");
  const replace = d.getByRole("button", { name: "Replace", exact: true });
  await replace.click();
  await expect.poll(() => notes[1].version).toBe(2);
  await expect(d.getByRole("status")).toHaveText("1 of 1 match in 1 note");
  await replace.click();
  await expect(d.getByRole("status")).toHaveText("No matches");
  await expect.poll(() => notes[1].version).toBe(3);
  expect(notes[1].markdown).toBe("---\ntitle: draft\n---\r\nfinal final");
  expect(writes).toEqual(["item:21", "item:21"]);
});

test("a newer draft prevents the entire reviewed batch from being overwritten", async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.goto("/notebook?title=First");
  const editor = page.getByLabel("Live Markdown note");
  await editor.fill("verifiedXYZ");
  const other = await page.context().newPage();
  await other.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await other.goto("/notebook?title=Second");
  const second = other.getByLabel("Live Markdown note");
  await second.fill("verifiedXYZ");
  await expect(other.getByText("Saved on this device.", { exact: true }).first()).toBeVisible();
  await editor.press("ControlOrMeta+f");
  const d = page.getByRole("dialog", { name: "Find and replace" });
  await d.getByLabel("All notes").check();
  await d.getByRole("textbox", { name: "Find", exact: true }).fill("verifiedXYZ");
  await d.getByRole("tab", { name: "Replace" }).click();
  await d.getByLabel("Replace with").fill("changed");
  await expect(d.getByRole("status")).toHaveText("1 of 2 matches in 2 notes");
  await second.fill("newer draft");
  await expect(other.getByText("Saved on this device.", { exact: true }).first()).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await d.getByRole("button", { name: "Replace all (2)" }).click();
  await expect(d.getByRole("status")).toContainText("A note changed");
  await page.reload();
  await other.reload();
  await expect(editor).toHaveText("verifiedXYZ");
  await expect(second).toHaveText("newer draft");
});
