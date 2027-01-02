import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

// These editor fixtures simulate the write and transform a public reader payload.
// Fetch that payload independently of the simulated editor session.
async function publicFixture(page: Page, route: Route) {
  const response = await page.request.get(route.request().url());
  expect(response.ok()).toBe(true);
  return response;
}

async function mockHadithPage(page: Page) {
  const response = await page.request.get("/api/v1/pages/bukhari:100?similar=defer");
  expect(response.ok()).toBe(true);
  const body = await response.body();
  await page.route("**/api/v1/pages/bukhari:100*", route =>
    route.fulfill({body, contentType: "application/json"}));
}

for (const width of [390, 1440]) {
  test(`hadith editor submits one bilingual draft and preserves it on conflict at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      sessionStorage.setItem(
        "islamdb-session",
        JSON.stringify({ uid: "editor", token: "fixture" }),
      );
      localStorage.setItem("hadithdb_edit_mode", "1");
    });
    await page.route("**/api/v1/login/session", (r) =>
      r.fulfill({ json: { user: { uid: "editor", admin: true } } }),
    );
    await page.route("**/api/v1/account/admin-link", (r) =>
      r.fulfill({ json: { href: "/admin" } }),
    );
    let saves = 0;
    await page.route("**/api/v1/admin/content/item/*", async (r) => {
      if (r.request().method() === "GET")
        return r.fulfill({
          json: {
            fields: {
              body_en: "English source",
              body: "النص",
              footnote_en: null,
              footnote: null,
              note_en: null,
              note: null,
            },
          },
        });
      expect(r.request().postDataJSON()).toEqual({
        changes: [{ field: "body", original: "النص", value: "نص جديد" },
          { field: "footnote_en", original: null, value: "Source note" },
          { field: "note", original: null, value: "تعليق" }],
      });
      saves++;
      await r.fulfill({
        status: 409,
        json: { error: "Another editor changed this field." },
      });
    });
    await page.goto("/bukhari:100");
    const trigger = page
      .getByRole("button", { name: "Edit hadith", exact: true })
      .first();
    await page.getByRole("button", {name:"Passage actions",exact:true}).first().click();
    await expect(page.getByRole("button", {name:"Link existing hadith"}).first()).toBeVisible();
    await trigger.click();
    const panel = page.getByRole("dialog", { name: "Edit hadith", exact: true });
    await expect(panel.getByLabel("English text", {exact:true})).toHaveText("English source");
    await expect(panel.locator(".cm-gutters")).toHaveCount(0);
    const arabic = panel.getByLabel("Arabic text", {exact:true});
    await expect(arabic).toHaveAttribute("dir", "rtl");
    await expect(panel.getByRole("button", { name: "Bold", exact: true })).toHaveCount(0);
    await arabic.fill("نص جديد");
    const footnote = panel.getByLabel("English footnotes", {exact:true});
    await expect(panel.getByRole("combobox")).toHaveCount(0);
    await footnote.fill("Source note");
    await panel.getByLabel("Arabic note", {exact:true}).fill("تعليق");
    await expect(arabic).toHaveText("نص جديد");
    await panel.getByRole("button", { name: "Save" }).click();
    await expect(panel.getByRole("alert")).toContainText("Another editor");
    await expect(arabic).toHaveText("نص جديد");
    await expect(footnote).toHaveText("Source note");
    const box = await panel.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await panel.getByRole("button", { name: "Cancel" }).click();
    await expect(panel).toHaveCount(0);
    await page.getByRole("button", {name:"Passage actions",exact:true}).first().click();
    await trigger.click();
    await expect(panel.getByLabel("Arabic text", {exact:true})).toHaveText("النص");
    expect(saves).toBe(1);
  });
}

test("hadith footer edits its own source and arrow keys stay in the editor", async ({ page }) => {
  await page.goto("/about");
  await expect.poll(() => page.evaluate(async () =>
    (await indexedDB.databases()).some(db => db.name === "islamdb" && db.version! >= 50)
  )).toBe(true);
  // Seed the current store so the save exercises scoped eviction after migration.
  await page.evaluate(async () => {
    const open = indexedDB.open("islamdb");
    await new Promise<void>((resolve, reject) => {
      open.onsuccess = () => {
        const tx = open.result.transaction("pages", "readwrite");
        const pages = tx.objectStore("pages");
        for (const id of [1, 2]) pages.put({key: "/fixture/" + id, data: {item: {id, body: "text"}}, used: 1, expires: 1});
        tx.oncomplete = () => { open.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      open.onerror = () => reject(open.error);
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem("hadithdb_edit_mode", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "editor", token: "fixture" }));
    sessionStorage.setItem("sunnah-seen", "1");
  });
  await page.route("**/api/v1/login/session", r =>
    r.fulfill({ json: { user: { uid: "editor", admin: true } } }));
  await page.route("**/api/v1/account/admin-link", r => r.fulfill({json: {href: "/admin"}}));
  await mockHadithPage(page);
  let change;
  await page.route("**/api/v1/admin/content/item/*", async r => {
    if (r.request().method() === "GET")
      return r.fulfill({ json: { fields: { footnote_en: "Source note", footnote: "حاشية" } } });
    change = r.request().postDataJSON();
    return r.fulfill({ json: { saved: true, cacheTags: ["item:1"] } });
  });
  await page.goto("/bukhari:100");
  const article = page.locator("#reading .hadith-record").first();
  await expect(article.getByRole("button", {name: "Edit Arabic footnote", exact: true})).toBeVisible();
  await article.locator('footer.footnote[lang="ar"] p').first().click();
  await expect(article.getByRole("textbox", { name: "Edit Arabic footnote" })).toHaveText("حاشية");
  await article.locator(".inline-source-editing").getByRole("button", { name: "Cancel" }).click();
  await article.getByRole("button", { name: "Edit English footnote", exact: true }).click();
  const editor = article.getByRole("textbox", { name: "Edit English footnote" });
  await expect(editor).toBeFocused();
  await editor.press("End");
  await editor.press("ArrowLeft");
  await page.keyboard.type("X");
  await editor.press("ArrowRight");
  await page.keyboard.type("Y");
  await expect(editor).toHaveText("Source notXeY");
  await expect(page).toHaveURL(/\/bukhari:100$/);
  await article.locator(".inline-source-editing").getByRole("button", { name: "Save" }).click();
  await expect(editor).toHaveCount(0);
  const remaining = await page.evaluate(() => new Promise<IDBValidKey[]>((resolve, reject) => {
    const open = indexedDB.open("islamdb");
    open.onsuccess = () => {
      const keys = open.result.transaction("pages").objectStore("pages").getAllKeys(IDBKeyRange.bound("/fixture/", "/fixture/~"));
      keys.onsuccess = () => { open.result.close(); resolve(keys.result); };
      keys.onerror = () => reject(keys.error);
    };
    open.onerror = () => reject(open.error);
  }));
  expect(remaining).toEqual(["/fixture/2"]);
  expect(change).toEqual({ changes: [{ field: "footnote_en", original: "Source note", value: "Source notXeY" }] });
});

test("edit mode alone grants no access to corpus editing", async ({
  page,
  request,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("hadithdb_edit_mode", "1"),
  );
  await page.goto("/bukhari:100");
  await expect(page.locator(".hadith-record").first()).toBeVisible();
  await expect(page.locator(".content-editor")).toHaveCount(0);
  const denied = await request.get("/api/v1/admin/content/book/0");
  expect(denied.status()).toBe(401);
});

for (const width of [390, 1440]) {
  test(`long inline passages expand as they are edited at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "editor", token: "fixture" }));
      localStorage.setItem("hadithdb_edit_mode", "1");
    });
    await page.route("**/api/v1/login/session", r =>
      r.fulfill({ json: { user: { uid: "editor", admin: true } } }));
    const arabicSource = "هذا نص عربي طويل يلتف على عدة أسطر. ".repeat(16);
    await page.route("**/api/v1/admin/content/item/*", r =>
      r.fulfill({ json: { fields: { body: arabicSource } } }));
    await page.goto("/bukhari:100");
    const article = page.locator("#reading .hadith-record").first();
    await article.getByRole("button", { name: "Edit Arabic text", exact: true }).first().click();
    const active = article.locator(".inline-source-editing");
    await expect(active.getByRole("textbox")).toHaveText(arabicSource.trim());
    await expect(active.locator(".cm-scroller")).toHaveCSS("overflow-y", "visible");
    const startingHeight = (await active.boundingBox())!.height;
    await active.getByRole("textbox").fill(arabicSource.repeat(2));
    await expect.poll(async () => (await active.boundingBox())!.height).toBeGreaterThan(startingHeight + 80);
    await expect(active.locator(".cm-scroller")).toHaveCSS("overflow-y", "visible");
    await active.getByRole("button", { name: "Cancel" }).click();
    await expect(active).toHaveCount(0);
  });

  test(`edits the visible passage in place at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      sessionStorage.setItem(
        "islamdb-session",
        JSON.stringify({ uid: "editor", token: "fixture" }),
      );
      localStorage.setItem("hadithdb_edit_mode", "1");
    });
    await page.route("**/api/v1/login/session", (r) =>
      r.fulfill({ json: { user: { uid: "editor", admin: true } } }),
    );
    await page.route("**/api/v1/account/admin-link", (r) =>
      r.fulfill({ json: { href: "/admin" } }),
    );
    let saves = 0;
    const save = Promise.withResolvers<void>();
    const saveRefresh = Promise.withResolvers<void>();
    let revised = false;
    let completeRevision!: () => void;
    const revisionPending = new Promise<void>(resolve => { completeRevision = resolve; });
    let completeRefresh!: () => void;
    const refreshPending = new Promise<void>(resolve => { completeRefresh = resolve; });
    await page.route("**/api/v1/pages/bukhari:100*", async (route) => {
      const response = await publicFixture(page, route);
      const data = await response.json();
      if (revised) await refreshPending;
      else if (saves) await saveRefresh.promise;
      if (saves) {
        data.item.body_en = revised ? "Revised source" : "Edited source";
        data.item.rendered = {...data.item.rendered, body_en: "<p>" + data.item.body_en + "</p>"};
      }
      return route.fulfill({ response, json: data });
    });
    await page.route("**/api/v1/admin/content/actions/item/*", async (route) => {
      const id = new URL(route.request().url()).pathname.split("/").pop();
      if (route.request().method() === "GET")
        return route.fulfill({
          json: {
            actions: [{ op: "hadith.revise", id, fields: [] }],
            revision: "",
          },
        });
      expect(route.request().postDataJSON()).toEqual({
        op: "hadith.revise",
        id,
        values: {},
        revision: "",
      });
      await revisionPending;
      revised = true;
      return route.fulfill({ json: { code: 200 } });
    });
    await page.route("**/api/v1/admin/content/item/*", async (r) => {
      if (r.request().method() === "GET")
        return r.fulfill({
          json: { fields: { body_en: "Source", body: "نص" } },
        });
      expect(r.request().postDataJSON()).toEqual({
        changes: [
          { field: "body_en", original: "Source", value: "Edited source" },
        ],
      });
      saves++;
      await save.promise;
      return r.fulfill({ json: { saved: true, refreshPending: true } });
    });
    await page.goto("/bukhari:100");
    const article = page.locator("#reading .hadith-record").first();
    const pencil = article
      .getByRole("button", { name: "Edit English text", exact: true })
      .first();
    await expect(pencil).toHaveAttribute("title", "Edit English text");
    const ink = () =>
      pencil
        .locator("i")
        .evaluate((i) => getComputedStyle(i, "::before").backgroundColor);
    expect(await ink()).toBe("rgb(112, 64, 163)");
    await page.evaluate(() =>
      document.documentElement.setAttribute("data-bs-theme", "dark"),
    );
    expect(await ink()).toBe("rgb(206, 165, 250)");
    await pencil.scrollIntoViewIfNeeded();
    const region = article
      .locator("section[lang=en] .inline-source-block")
      .first();
    const before = await region.boundingBox();
    await page.evaluate(() => {
      document.body.dataset.readerInstance = "kept";
    });
    const active = article.locator(".inline-source-editing");
    await article.getByRole("button", { name: "Edit Arabic text", exact: true }).first().click();
    await expect(active.getByRole("textbox")).toHaveText("نص");
    await expect(active.getByRole("button", { name: "Switch to Markdown editing" })).toHaveCount(0);
    await active.getByRole("textbox").fill("تعديل");
    await active.getByRole("button", { name: "Cancel" }).click();
    await expect(active).toHaveCount(0);
    expect(saves).toBe(0);
    await region
      .locator(".inline-source-original")
      .locator("p")
      .first()
      .click();
    await expect(active.getByRole("textbox")).toBeFocused();
    await expect(article.locator(".content-editor-panel")).toHaveCount(0);
    const editingBox = await region.boundingBox();
    expect(Math.abs(editingBox!.height - before!.height)).toBeLessThan(2);
    await active.getByRole("textbox").fill("Edited source");
    const scrollBefore = await page.evaluate(() => scrollY);
    const progress = page.locator(".page-load-progress");
    await active.getByRole("button", { name: "Save" }).click();
    await expect(progress).toBeVisible();
    const refreshAfterSave = page.waitForRequest("**/api/v1/pages/bukhari:100*");
    save.resolve();
    await refreshAfterSave;
    await expect(progress).toBeVisible();
    saveRefresh.resolve();
    await expect(progress).toBeHidden();
    await expect(active).toHaveCount(0);
    await expect(region).toContainText("Edited source");
    await expect(page.locator(".admin-save-toast").getByRole("status")).toContainText("Saved · English text");
    expect(
      await page.evaluate(() => document.body.dataset.readerInstance),
    ).toBe("kept");
    expect(
      Math.abs((await page.evaluate(() => scrollY)) - scrollBefore),
    ).toBeLessThan(3);
    expect(saves).toBe(1);
    await article.getByRole("button", {name:"Passage actions"}).click();
    await article
      .getByRole("button", { name: "Revise Arabic and English", exact: true })
      .click();
    await expect(progress).toBeVisible();
    const refreshing = page.waitForRequest("**/api/v1/pages/bukhari:100*");
    completeRevision();
    await refreshing;
    await expect(progress).toBeVisible();
    completeRefresh();
    await expect(region).toContainText("Revised source");
    await expect(progress).toBeHidden();
    expect(
      await page.evaluate(() => document.body.dataset.readerInstance),
    ).toBe("kept");
  });
}

async function enableBookEditing(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "editor", token: "fixture" }),
    );
    localStorage.setItem("hadithdb_edit_mode", "1");
  });
  await page.route("**/api/v1/login/session", (r) =>
    r.fulfill({ json: { user: { uid: "editor", admin: true } } }),
  );
  await page.route("**/api/v1/account/admin-link", (r) =>
    r.fulfill({ json: { href: "/admin" } }),
  );
}

test("book pencils save each heading and short name independently", async ({ page }) => {
  await enableBookEditing(page);
  const response = await page.request.get("/api/v1/pages/hisn");
  const data = await response.json();
  const fields = data.book;
  const fullTitle = fields.title_en;
  const updates: string[] = [];
  await page.route("**/api/v1/admin/content/intro-drafts/*", r => r.fulfill({ json: [] }));
  await page.route("**/api/v1/**/hisn/**outline*", r => r.fulfill({ json: { items: [] } }));
  await page.route("**/api/v1/pages/hisn*", r => r.fulfill({ response, json: data }));
  await page.route("**/api/v1/admin/content/book/*", r => {
    if (r.request().method() === "GET") return r.fulfill({ json: { fields } });
    const { changes } = r.request().postDataJSON();
    expect(changes).toHaveLength(1);
    const { field, original, value } = changes[0];
    expect(original).toBe(fields[field]);
    fields[field] = value;
    updates.push(field);
    return r.fulfill({ json: { saved: true } });
  });
  await page.goto("/hisn");
  await expect(page.getByRole("button", { name: "Edit English TOC title" })).toBeVisible();
  await page.locator("#toc-details-toggle").click();
  for (const [field, label, value] of [
    ["name_en", "English TOC title", "Updated heading"],
    ["name", "Arabic TOC title", "عنوان الكتاب"],
    ["shortName_en", "English short name", "Short"],
    ["shortName", "Arabic short name", "مختصر"],
  ]) {
    const name = "Edit " + label;
    const button = page.getByRole("button", { name, exact: true });
    await button.click();
    const box = page.getByRole("textbox", { name, exact: true });
    await expect(box).toHaveAttribute("dir", field.endsWith("_en") ? "ltr" : "rtl");
    await box.fill(value);
    await box.press("Control+Enter");
    await expect(button.locator("..")).toContainText(value);
    expect(updates.at(-1)).toBe(field);
  }
  await expect(page.locator("#book-details")).toContainText(fullTitle);
  for (const label of ["Author’s death", "Publication year", "Publisher", "Aqidah", "Book size"]) {
    await expect(page.getByRole("button", { name: "Edit " + label.toLowerCase(), exact: true })).toBeVisible();
  }
});

test("editing a TOC title keeps its chapter expanded and its link in place", async ({
  page,
}) => {
  await enableBookEditing(page);
  let saved = false;
  await page.route("**/api/v1/admin/content/heading/*", (r) => {
    if (r.request().method() === "GET")
      return r.fulfill({ json: { fields: { title_en: "Before" } } });
    saved = true;
    return r.fulfill({ json: { saved: true } });
  });
  await page.route("**/api/v1/reader/hadith/bukhari/outline", async (r) => {
    const response = await publicFixture(page, r),
      data = await response.json();
    if (saved) data.items[0].title_en = "Updated chapter";
    return r.fulfill({ response, json: data });
  });
  await page.goto("/bukhari");
  const row = page.locator('tr.chapter[data-chapter="1"]').first();
  const toggle = row.locator("button[aria-expanded]").first();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const title = row.locator("td[lang=en] .inline-source-original a").first();
  await title.click();
  const box = row.getByRole("textbox", { name: "Edit English title" });
  await box.fill("Updated chapter");
  await toggle.focus();
  await expect(title).toHaveText("Updated chapter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(new URL(page.url()).pathname).toBe("/bukhari");
});

function pickerPage(params: URLSearchParams) {
  const offset = params.get("offset");
  expect(["0", "39"]).toContain(offset);
  const first = offset === "0";
  return {
    items: Array.from({length:first ? 25 : 6}, (_,i) => {
      const number = i + (first ? 1 : 26);
      return { id: number, ref: "bukhari:" + number, fragment: "Matching narration " + number };
    }),
    next:first ? 39 : null, more:first ? 6 : 0,
  };
}

async function checkPickerPages(panel: Locator) {
  const rows = panel.locator(".hadith-picker-result");
  await expect(rows).toHaveCount(25);
  const more = panel.getByRole("button", {name:"Load 6 more ↓"});
  await more.scrollIntoViewIfNeeded();
  if (more.page().viewportSize()?.width === 1440) {
    await rows.last().press("ArrowDown");
    await expect(more).toBeFocused();
    await more.press("Enter");
    await expect(rows.nth(25)).toBeFocused();
  } else await more.click();
  await expect(rows).toHaveCount(31);
  await expect(rows.locator("strong")).toHaveText(Array.from({length:31}, (_,i) => "bukhari:" + (i + 1)));
  await expect(more).toHaveCount(0);
}

test("replacing a virtual source refreshes the mounted collection entry", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "editor", token: "fixture" }),
    );
    localStorage.setItem("hadithdb_edit_mode", "1");
  });
  await page.route("**/api/v1/login/session", (r) =>
    r.fulfill({ json: { user: { uid: "editor", admin: true } } }),
  );
  await page.route("**/api/v1/account/admin-link", (r) =>
    r.fulfill({ json: { href: "/admin" } }),
  );
  await page.route("**/api/v1/admin/content/hadith-picker?*", route => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get("exclude")).toBe("fixture");
    expect(params.has("excludeSimilar")).toBe(false);
    return route.fulfill({json:pickerPage(params)});
  });
  let replaced = "";
  await page.route("**/api/v1/admin/content/actions/virtual/*", (r) => {
    const id = new URL(r.request().url()).pathname.split("/").pop()!;
    if (r.request().method() === "GET")
      return r.fulfill({
        json: {
          revision: "fixture",
          actions: [
            {
              op: "hadith_virtual.replace_selected",
              id,
              label: "Replace source hadith",
              fields: [
                {
                  key: "reference",
                  label: "Original hadith reference",
                  type: "reference",
                  value: "",
                },
              ],
            },
          ],
        },
      });
    expect(r.request().postDataJSON().values.reference).toBe("bukhari:100");
    replaced = id;
    return r.fulfill({ json: { code: 200 } });
  });
  await page.route("**/api/v1/pages/riyad/1/1*", async (r) => {
    const response = await publicFixture(page, r),
      data = await response.json();
    const changed = data.items.find(
      (item: { virtualId: number }) => String(item.virtualId) === replaced,
    );
    if (changed) {
      changed.body_en = "Replacement narration";
      changed.rendered = {...changed.rendered, body_en: "<p>Replacement narration</p>"};
    }
    return r.fulfill({ response, json: data });
  });
  await page.goto("/riyad/1/1");
  await page.getByRole("button", {name:"Passage actions",exact:true}).first().click();
  await page
    .getByRole("button", { name: "Replace source hadith" })
    .first()
    .click();
  const panel = page.getByRole("dialog", { name: "Replace source hadith" });
  await panel.getByLabel("Original hadith reference").fill("matching");
  await checkPickerPages(panel);
  await panel.getByLabel("Original hadith reference").fill("bukhari:100");
  await page.evaluate(() => (document.body.dataset.instance = "kept"));
  const top = await page.evaluate(() => scrollY);
  await panel.getByRole("button", { name: "Replace source hadith" }).click();
  await expect(
    page.getByText("Replacement narration", { exact: true }).first(),
  ).toBeVisible();
  expect(await page.evaluate(() => document.body.dataset.instance)).toBe(
    "kept",
  );
  expect(Math.abs((await page.evaluate(() => scrollY)) - top)).toBeLessThan(4);
});

for (const width of [390, 1440]) {
  test(`similar hadith actions use the displayed pair at ${width}px`, async ({page}) => {
    await page.setViewportSize({ width, height: 850 });
    await page.addInitScript(() => {
      sessionStorage.setItem("sunnah-seen", "1");
      sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "editor", token: "fixture" }));
      localStorage.setItem("hadithdb_edit_mode", "1");
    });
    await page.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"editor",admin:true}}}));
    await page.route("**/api/v1/account/admin-link", r => r.fulfill({json:{href:"/admin"}}));
    const original = await (await page.request.get("/api/v1/pages/bukhari:100")).json();
    await mockHadithPage(page);
    const parent = String(original.item.id);
    let reference = original.similar.find((row: {similarCandidate:boolean}) => row.similarCandidate).internal_ref, state = "candidate";
    await page.route("**/api/v1/reader/hadith/bukhari/similar/100", async r => {
      const response = await publicFixture(page, r), data = await response.json();
      const match = data.similar[0];
      reference = match.internal_ref;
      if (state === "removed") data.similar = [];
      else match.similarCandidate = state === "candidate";
      await r.fulfill({response, json:data});
    });
    await page.route("**/api/v1/admin/content/actions/item/*", async r => {
      expect(new URL(r.request().url()).pathname.split("/").pop()).toBe(parent);
      if (r.request().method() === "GET") return r.fulfill({json:{revision:"fixture", actions:
        ["add", "demote", "del"].map(op => ({ op: "hadiths_sim." + op, id: parent, label:op,
          destructive: op !== "add", fields:[{key:"reference",label:"Original hadith reference",type:"reference",value:""}] }))}});
      const {op,values,referenceId} = r.request().postDataJSON();
      expect(values.reference).toBe(reference);
      if (op === "hadiths_sim.add" && state === "removed")
        expect(referenceId).toBe(Number(original.similar[0].id));
      state = op.endsWith(".add") ? "confirmed" : op.endsWith(".demote") ? "candidate" : "removed";
      return r.fulfill({json:{code:200}});
    });
    await page.route("**/api/v1/admin/content/hadith-picker?*", r => {
      const params = new URL(r.request().url()).searchParams;
      expect(params.get("exclude")).toBe(parent);
      expect(params.get("excludeSimilar")).toBe("1");
      if (params.get("q") === "many matches") return r.fulfill({json:pickerPage(params)});
      const fragment = params.get("q") === "الأعمال" ? "<mark>الأعمال</mark> بالنيات" :
        "<mark>Matching</mark> source text &amp; more<script>unsafe</script>";
      return r.fulfill({json:[{ id:original.similar[0].id, ref:reference, fragment }]});
    });
    page.on("dialog", dialog => dialog.accept());
    await page.goto("/bukhari:100");
    const section = page.locator("#similar");
    await section.locator(":scope > details > summary").click();
    const record = section.locator(".hadith-similar-record").first();
    const menu = record.getByRole("button", {name:"Passage actions"});
    await menu.scrollIntoViewIfNeeded();
    await page.evaluate(async () => { await document.fonts.ready; });
    await menu.evaluate(el => el.scrollIntoView({block:"center", behavior:"instant"}));
    const top = (await menu.boundingBox())!.y;
    await page.evaluate(() => { document.body.dataset.instance = "kept"; });
    async function choose(label: string) {
      await menu.click();
      await record.getByRole("button", {name:label,exact:true}).click();
    }
    await choose("Mark as similar");
    await expect(record.locator('[title="Mark as candidate"]')).toBeAttached();
    await expect.poll(async () => Math.abs((await menu.boundingBox())!.y - top)).toBeLessThan(5);
    await choose("Mark as candidate");
    await expect(record.locator('[title="Mark as similar"]')).toBeAttached();
    await choose("Remove association");
    await expect(section.locator(".hadith-similar-record")).toHaveCount(0);
    await section.getByRole("button", {name:"Similar Hadiths actions", exact:true}).click();
    await section.getByRole("button",{name:"Add similar hadith"}).click();
    const picker = page.getByRole("dialog",{name:"Add similar hadith"});
    const input = picker.getByRole("searchbox", {name:"Hadith text or reference"});
    const result = picker.locator(".hadith-picker-result");
    await input.fill("many matches");
    await checkPickerPages(picker);
    await input.fill(reference);
    await expect(result.locator("strong")).toHaveText(reference);
    await input.fill("الأعمال");
    await expect(result.locator("mark")).toHaveText("الأعمال");
    await expect(result).toHaveAttribute("dir", "rtl");
    await input.fill("matching text");
    await expect(result.locator("mark")).toHaveText("Matching");
    await expect(result).toHaveText(reference + " Matching source text & more");
    await expect(picker.locator(".content-editor-icon.btn-primary")).toBeDisabled();
    if (width === 390) await result.click();
    else {
      await input.press("ArrowDown");
      await expect(result).toBeFocused();
      await page.keyboard.press("Enter");
    }
    await expect(record.locator('[title="Mark as candidate"]')).toBeAttached();
    expect(await page.evaluate(() => document.body.dataset.instance)).toBe("kept");
  });
}

test("al-Ayni's Bukhari 3385 editor recovers from a busy database and keeps an unsaved draft", async ({page}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    localStorage.setItem("islamdb-session", JSON.stringify({uid: "editor", token: "fixture"}));
    localStorage.setItem("hadithdb_edit_mode", "1");
  });
  await page.route("**/api/v1/login/session", r => r.fulfill({json: {user: {uid: "editor", admin: true}}}));
  await page.route("**/api/v1/account/admin-link", r => r.fulfill({json: {href: "/admin"}}));
  let reads = 0, writes = 0;
  await page.route("**/api/v1/admin/content/sharh/35619", async r => {
    expect(await r.request().headerValue("authorization")).toBe("Bearer fixture");
    if (r.request().method() === "GET" && ++reads > 2)
      return r.fulfill({json: {fields: {text_en: "English source", text: "النص"}}});
    if (r.request().method() === "PATCH") {
      writes++;
      if (writes === 2) return r.fulfill({json: {ok: true}});
    }
    return r.fulfill({status: 503, json: {error: "Service unavailable"}});
  });
  await page.goto("/bukhari:3385#note-sharh-35619");
  const article = page.locator("#note-sharh-35619");
  await article.getByRole("button", {name: "Explanation actions"}).click();
  await article.getByRole("button", {name: "Edit explanation", exact: true}).click();
  const dialog = page.getByRole("dialog", {name: "Edit explanation"});
  await expect(dialog.getByRole("alert")).toContainText("temporarily unavailable");
  expect(reads).toBe(2);
  await dialog.getByRole("button", {name: "Retry loading source"}).click();
  const english = dialog.getByLabel("English", {exact: true});
  await english.fill("Edited source");
  await dialog.getByRole("button", {name: "Save", exact: true}).click();
  await expect(dialog.getByRole("alert")).toContainText("temporarily unavailable");
  await expect(english).toHaveText("Edited source");
  expect(writes).toBe(1);
  await dialog.getByRole("button", {name: "Save", exact: true}).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(2);
});

test("inline tafsir Markdown renders without outlines around its widgets", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({uid: "editor", token: "fixture"}));
    localStorage.setItem("hadithdb_edit_mode", "1");
  });
  await page.route("**/api/v1/login/session", route =>
    route.fulfill({json: {user: {uid: "editor", admin: true}}}));
  await page.route("**/api/v1/account/admin-link", r => r.fulfill({json: {href: "/admin"}}));
  const save = Promise.withResolvers<void>();
  await page.route("**/api/v1/admin/content/commentary/*", async route => {
    if (route.request().method() === "PATCH") {
      await save.promise;
      return route.fulfill({status: 409, json: {error: "Concurrent edit"}});
    }
    return route.fulfill({json: {fields: {text_en: "# Sūrat al-Ikhlāṣ\n\n- Review: Sun Letter[^1]\n\n[^1]: Read the ṣād with its shaddah."}}});
  });
  await page.goto("/quran/tafsir/easy-tajwid/quran:112:2");
  const passage = page.locator(".tafsir-commentary").filter({hasText: "Sūrat al-Ikhlāṣ 112:2"});
  await passage.getByRole("button", {name: "Edit English text", exact: true}).click();
  const editor = passage.locator(".notebook-live-editor");
  await expect(editor.getByRole("textbox")).toBeFocused();
  await expect(editor.locator(".notebook-live-bullet")).toBeVisible();
  await expect(editor.locator(".community-edit-footnote")).toContainText("shaddah");
  await expect(editor).toHaveCSS("box-shadow", "none");
  expect(await editor.locator("[contenteditable]").evaluateAll(nodes =>
    nodes.filter(node => getComputedStyle(node).outlineStyle !== "none").length)).toBe(0);
  await editor.getByRole("textbox").fill("Edited commentary");
  await passage.getByRole("button", {name: "Save", exact: true}).click();
  const progress = page.locator(".page-load-progress");
  await expect(progress).toBeVisible();
  save.resolve();
  await expect(passage.getByRole("alert")).toHaveText("Concurrent edit");
  await expect(progress).toBeHidden();
  await expect(editor.getByRole("textbox")).toHaveText("Edited commentary");
});

test("a background save can fail while another field stays editable", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({ uid: "editor", token: "fixture" }));
    localStorage.setItem("hadithdb_edit_mode", "1");
  });
  await page.route("**/api/v1/login/session", route =>
    route.fulfill({ json: { user: { uid: "editor", admin: true } } }));
  await page.route("**/api/v1/account/admin-link", r => r.fulfill({json: {href: "/admin"}}));
  await mockHadithPage(page);
  const release = Promise.withResolvers<void>();
  const messages: string[] = [];
  page.on("console", message => messages.push(message.text()));
  await page.route("**/api/v1/admin/content/item/*", async route => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { fields: { body_en: "First", footnote_en: "Second" } } });
    if (route.request().postDataJSON().changes[0].field === "body_en") {
      await release.promise;
      return route.fulfill({ status: 409, json: { error: "Another editor changed this field." } });
    }
    return route.fulfill({ json: { saved: true } });
  });
  await page.goto("/bukhari:100");
  const article = page.locator("#reading .hadith-record").first();
  const open = async () => {
    await article.getByRole("button", { name: "Passage actions" }).click();
    await article.getByRole("button", { name: "Edit hadith", exact: true }).click();
  };
  await open();
  const modal = page.getByRole("dialog", { name: "Edit hadith" });
  await modal.getByLabel("English text", { exact: true }).fill("Retain this draft");
  await modal.getByRole("button", { name: "Save" }).click();
  await expect(modal).toBeHidden();
  await article.getByRole("button", { name: "Edit English footnote", exact: true }).click();
  const field = article.getByRole("textbox", { name: "Edit English footnote" });
  await field.fill("Another change");
  release.resolve();
  await expect(page.locator(".admin-save-toast").getByRole("alert")).toContainText("Another editor");
  await expect(field).toBeFocused();
  await article.locator(".inline-source-editing").getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".admin-save-toast")).toHaveCount(2);
  const toasts = page.locator(".admin-save-toast");
  const newest = await toasts.first().boundingBox();
  const oldest = await toasts.last().boundingBox();
  expect(newest!.y + newest!.height).toBeLessThanOrEqual(oldest!.y);
  await expect(toasts.first()).toHaveCSS("font-size", "14px");
  for (const icon of [".bi-check", ".bi-info-circle"]) {
    const mask = await toasts.locator(icon).evaluate(node => getComputedStyle(node, "::before").maskImage);
    expect(mask).toContain("url(");
  }
  await expect(toasts.first()).toHaveText("Saved · English footnote");
  expect(messages.filter(message => message.includes("[Admin edit]"))).toHaveLength(2);
  await open();
  await expect(modal.getByLabel("English text", { exact: true })).toHaveText("Retain this draft");
  await modal.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".admin-save-toast")).toHaveCount(0, {timeout: 15000});
});

for (const width of [390, 1440]) {
  test(`legacy grade controls belong to the section at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await enableBookEditing(page);
    await page.route("**/api/v1/admin/content/actions/item/*", r => {
      const id = new URL(r.request().url()).pathname.split("/").pop();
      return r.fulfill({json:{revision:"fixture",actions:["grade","grader"].map(key => ({
        op: "hadith." + key + "Id", id, label: "Legacy " + key,
        fields: [{key:"value", label:key, type:"select", value:"-1", options:[{value:"-1",label:"Current " + key}]}],
      }))}});
    });
    if (width === 390) {
      await page.route("**/api/v1/pages/suyuti:4a*", async route => {
        const data = await (await publicFixture(page, route)).json();
        await route.fulfill({ json: { ...data, opinions: [], grades: [], legacyGrades: [] } });
      });
      await page.goto("/suyuti:3a");
      await page.locator('a[href="/suyuti:4a"]:visible').first().click({timeout:5000});
      await expect(page).toHaveURL(/suyuti:4a/);
      await expect(page.locator(".hadith-grade-opinion")).toHaveCount(0);
    } else {
      await page.goto("/suyuti:4a");
      await expect(page.locator(".hadith-grade-opinion").first()).toBeVisible();
    }
    const grades = page.locator("#grades");
    const menu = grades.getByRole("button", { name: "Scholarly Grades actions" });
    await menu.scrollIntoViewIfNeeded();
    for (const name of ["Legacy grade", "Legacy grader"]) {
      await menu.click();
      const action = grades.getByRole("button", { name, exact:true });
      await expect(action).toBeVisible();
      await expect(grades.locator(".hadith-grade-opinion").getByRole("button", { name, exact:true })).toHaveCount(0);
      await action.click();
      const dialog = page.getByRole("dialog", { name, exact:true });
      await expect(dialog.locator("select")).toBeVisible();
      await dialog.getByRole("button", { name:"Cancel" }).click();
    }
  });
}

test("physical notes start collapsed separately from source footnotes", async ({page}) => {
  await enableHadithEditor(page);
  await page.route("**/api/v1/pages/bukhari:100*", async route => {
    const response = await publicFixture(page, route);
    const data = await response.json();
    Object.assign(data.item, {note_en:"Editorial preview\n\nExpanded paragraph", footnote_en:"Printed footnote"});
    delete data.item.rendered;
    await route.fulfill({response, json:data});
  });
  await page.route("**/api/v1/admin/content/item/*", route => {
    if (route.request().method() === "GET")
      return route.fulfill({json:{fields:{note_en:null,footnote_en:"Printed footnote"}}});
    return route.fulfill({json:{saved:true}});
  });
  await page.goto("/bukhari:100");
  await page.getByRole("button", {name:"Passage actions",exact:true}).first().click();
  await page.getByRole("button", {name:"Edit hadith",exact:true}).first().click();
  const dialog = page.getByRole("dialog",{name:"Edit hadith"});
  await dialog.getByLabel("English note",{exact:true}).fill("Editorial preview\n\nExpanded paragraph");
  await dialog.getByRole("button",{name:"Save",exact:true}).click();
  const article = page.locator("#reading .hadith-record").first();
  const note = article.locator('footer[lang="en"] details:has(summary[aria-label="Note"])');
  await expect(note).toHaveJSProperty("open",false);
  await expect(article).toContainText("Printed footnote");
  await expect(note.locator("summary")).toContainText("Editorial preview");
  await note.locator("summary").click();
  await expect(note).toHaveJSProperty("open",true);
  await expect(note).toContainText("Expanded paragraph");
});

test("physical passage actions insert originals and link sources without editing the anchor", async ({page}) => {
  await enableHadithEditor(page);
  const original = "A new original report";
  let inserts = 0, links = 0;
  await page.route("**/api/v1/admin/content/**", async r => {
    const request = r.request();
    const path = new URL(request.url()).pathname;
    const id = path.split("/").at(-1)!;
    if (path.includes("/insert-item/")) {
      if (request.method() === "GET") return r.fulfill({json:{fields:{body_en:null,body:null,footnote_en:null,footnote:null,note_en:null,note:null}}});
      expect(request.postDataJSON().changes).toEqual([
        {field:"body_en",original:null,value:original},
        {field:"footnote_en",original:null,value:"Footnote"},
        {field:"note",original:null,value:"تعليق"},
      ]);
      inserts++;
      return r.fulfill({json:{saved:true}});
    }
    if (path.includes("/actions/item/")) {
      const op = "hadith_virtual.add_after_item";
      if (request.method() === "GET") return r.fulfill({json:{revision:"",actions:[{op,id,label:"Link existing hadith",
        fields:[{type:"reference",key:"reference",label:"Original hadith reference",value:""}]}]}});
      expect(request.postDataJSON()).toMatchObject({id,op,values:{reference:"muslim:1"}});
      links++;
      return r.fulfill({json:{code:200}});
    }
    if (path.endsWith("/hadith-picker")) return r.fulfill({json:{items:[],nextOffset:null}});
    return r.abort();
  });
  await page.route("**/api/v1/pages/bukhari:100*", async route => {
    const data = await (await publicFixture(page,route)).json();
    if (links) {
      data.book.mixed = 1;
      Object.assign(data.item, {virtualId:12345,sourceAlias:"muslim",displayNumber:"100a",num:"1",note_en:"Collection note"});
    }
    return route.fulfill({json:data});
  });
  await page.goto("/bukhari:100");
  const menu = page.getByRole("button",{name:"Passage actions",exact:true}).first();
  const create = page.getByRole("button",{name:"Insert original hadith",exact:true}).first();
  const dialog = page.getByRole("dialog",{name:"Insert original hadith"});
  await menu.click();
  await create.click();
  await expect(dialog.getByLabel("English text",{exact:true})).toHaveText("");
  await dialog.getByRole("button",{name:"Cancel"}).click();
  expect(inserts).toBe(0);
  await menu.click();
  await create.click();
  await dialog.getByLabel("English text",{exact:true}).fill(original);
  await dialog.getByLabel("English footnotes",{exact:true}).fill("Footnote");
  await dialog.getByLabel("Arabic note",{exact:true}).fill("تعليق");
  await dialog.getByRole("button",{name:"Save"}).click();
  await expect.poll(()=>inserts).toBe(1);
  await menu.click();
  await page.getByRole("button",{name:"Link existing hadith"}).first().click();
  const link = page.getByRole("dialog",{name:"Link existing hadith"});
  await link.getByLabel("Original hadith reference").fill("muslim:1");
  await link.getByRole("button",{name:"Link existing hadith"}).click();
  await expect.poll(()=>links).toBe(1);
  await expect(page.locator("#reading .hadith-record").first()).toContainText("Collection note");
  await menu.click();
  const actions = page.getByRole("group",{name:"Passage actions"}).first();
  for (const name of ["Edit collection note","Edit source hadith","Replace source hadith","Collection numbering","Insert original hadith","Link existing hadith","Remove virtual entry"])
    await expect(actions.getByRole("button",{name,exact:true})).toBeVisible();
  await expect(actions.getByRole("button",{name:"Delete source passage"})).toHaveCount(0);
  await page.route("**/api/v1/admin/content/insert-virtual/12345", r =>
    r.fulfill({json:{fields:{body_en:null,body:null}}}));
  await create.click();
  await expect(dialog.getByLabel("English text",{exact:true})).toHaveText("");
  await dialog.getByRole("button",{name:"Cancel"}).click();
});

async function enableHadithEditor(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen","1");
    sessionStorage.setItem("islamdb-session", JSON.stringify({uid:"editor",token:"fixture"}));
    localStorage.setItem("hadithdb_edit_mode","1");
  });
  await page.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"editor",admin:true}}}));
  await page.route("**/api/v1/account/admin-link", r => r.fulfill({json:{href:"/admin"}}));
}
