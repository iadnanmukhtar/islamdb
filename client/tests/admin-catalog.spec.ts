import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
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
});

for (const width of [390, 1440]) {
  test(`catalog managers and merge target at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const writes: string[] = [];
    await page.route("**/api/v1/admin/content/catalog/**", (r) => {
      const path = new URL(r.request().url()).pathname;
      if (r.request().method() === "POST") {
        const data = r.request().postDataJSON();
        if (path.endsWith("aliases/save"))
          expect(data).toEqual({ id: 2, value: "renamed" });
        if (path.endsWith("legacy/save"))
          expect(data.grader.shortName_en).toBe("Editor");
        if (path.endsWith("grade/merge")) {
          expect(data.targetKey).toBe("a");
          expect(data.mergeKeys).toEqual(["a", "b"]);
        }
        writes.push(path);
        return r.fulfill({ json: { code: 200, message: "Saved" } });
      }
      const rows = path.endsWith("aliases")
        ? [
            {
              id: 2,
              type: "hadith",
              alias: "source",
              shortName_en: "Source book",
            },
          ]
        : path.endsWith("legacy")
          ? []
          : [
              { key: "a", value_ar: "أ", value_en: "First" },
              { key: "b", value_ar: "ب", value_en: "Second" },
            ];
      return r.fulfill({ json: rows });
    });
    await page.goto("/admin");
    await page.getByRole("button", { name: /Source book/ }).click();
    await page.getByLabel("Alias", { exact: true }).fill("renamed");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Saved · Book aliases" }),
    ).toBeVisible();
    await page.getByLabel("Manage", { exact: true }).selectOption("legacy");
    await page.getByRole("button", { name: "Add record" }).click();
    await page.getByLabel("English short name").fill("Editor");
    await page.getByLabel("Arabic short name").fill("محرر");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Saved · Legacy graders" }),
    ).toBeVisible();
    await page.getByLabel("Manage", { exact: true }).selectOption("grade");
    await page.getByRole("button", { name: /First/ }).click();
    const checks = page.getByRole("checkbox", { name: /Select for merge/ });
    await checks.nth(0).check();
    await checks.nth(1).check();
    page.once("dialog", (d) => d.accept());
    await page
      .getByRole("button", { name: "Merge selected into this pair" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Saved · Grades" }),
    ).toBeVisible();
    expect(writes).toHaveLength(3);
  });
}
test("library exposes the selected book and hadith metadata has contextual actions", async ({
  page,
}) => {
  await page.goto("/books?sharh");
  const trigger = page
    .getByRole("button", { name: /Edit book metadata for/ })
    .first();
  await expect(trigger).toBeVisible();
  await page.goto("/bukhari:100");
  await expect(page.getByRole("button", { name: "Enrich from hdith.com" })).toHaveCount(0);
  await page.locator("#grades h2 .admin-action-toggle").first().click();
  await expect(
    page
      .locator("#grades")
      .getByRole("button", { name: "Add scholarly grade" }),
  ).toBeVisible();
  await page.locator("#explanations h2 .admin-action-toggle").first().click();
  await expect(
    page
      .locator("#explanations")
      .getByRole("button", { name: "Add explanation" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Import Dorar explanation" })).toHaveCount(0);
  await page.locator("#narrators h2 .admin-action-toggle").first().click();
  await expect(
    page
      .locator("#narrators")
      .getByRole("button", { name: "Add chain narrator" }),
  ).toBeVisible();
});

test("TOC item selection stays within the opened heading", async ({page}) => {
  await page.goto("/bukhari");
  const cell = page.locator("td:has(.admin-action-menu)").first();
  await cell.getByLabel("Heading actions",{exact:true}).first().click();
  const title = cell.locator(".inline-source").first();
  // The action description uses the same heading IDs as the served outline.
  const outline = await (await page.request.get("/api/v1/reader/hadith/bukhari/outline")).json();
  const heading = String(outline.items[0].id);
  await page.route("**/api/v1/admin/content/actions/book/*",r => {
    const id = r.request().url().split("/").pop();
    if (r.request().method() === "POST") {
      const data = r.request().postDataJSON();
      expect(data.values).toEqual({itemId:"second",headingId:"dest"});
      return r.fulfill({json:{code:200}});
    }
    return r.fulfill({json:{revision:"fixture", actions:[{
      op:"structure.assign", id, label:"Assign passage to heading", fields:[
        {key:"itemId",label:"Passage",value:"first",options:[
          {value:"first",label:"Elsewhere",heading:"other"},
          {value:"second",label:"Owned",heading},
        ]},
        {key:"headingId",label:"Heading",value:"dest",options:[{value:"dest",label:"Destination"}]},
      ],
    }]}});
  });
  await cell.getByRole("button",{name:"Move items under this heading"}).click();
  const panel=page.getByRole("dialog",{name:"Move items under this heading"});
  await expect(panel.getByRole("combobox",{name:"Passage",exact:true})).toHaveValue("second");
  await expect(panel.getByRole("option",{name:"Elsewhere"})).toHaveCount(0);
  await panel.getByRole("button",{name:"Assign passage to heading"}).click();
  await expect(panel).toHaveCount(0);
  await expect(title).toBeVisible();
});

test("Quran passage range shows the Arabic and English preview", async ({page}) => {
  await page.route("**/api/v1/admin/content/actions/heading/*",r => r.fulfill({json:{revision:"fixture",actions:[{
    id:r.request().url().split("/").pop(),op:"toc.passageRange",label:"Change passage range",fields:[
      {key:"startAyah",label:"First ayah",type:"number",value:"1"},
      {key:"endAyah",label:"Last ayah",type:"number",value:"2"},
    ],
  }]}}));
  await page.route("**/api/v1/admin/content/preview/*/*/*",r => r.fulfill({json:[{body:"النص",body_en:"Selected verses"}]}));
  await page.goto("/quran/en-khattab/1/1");
  await page.locator(".quran-study-section-header").first().getByRole("button",{name:"Heading actions"}).click();
  await page.getByRole("button",{name:"Change passage range"}).first().click();
  const panel=page.getByRole("dialog",{name:"Change passage range"});
  await expect(panel.getByText("Selected verses")).toBeVisible();
  await expect(panel.getByText("النص")).toHaveAttribute("dir","rtl");
});

test("virtual numbering shares a dialog and keeps the menu on the title line", async ({ page }) => {
  await page.route("**/api/v1/admin/content/actions/virtual/*", route => {
    const id = route.request().url().split("/").pop();
    return route.fulfill({ json: { revision: "fixture", actions: [
      { op: "hadith_virtual.num", id, label: "Collection reference", fields: [{ key: "value", label: "Reference", value: "3" }] },
      { op: "hadith_virtual.num0", id, label: "Collection sort number", fields: [{ key: "value", label: "Sort number", value: "30" }] },
    ] } });
  });
  await page.goto("/nawawi40:3");
  const record = page.locator(".hadith-record").first();
  const title = record.getByRole("heading", { name: /five pillars/i }).first();
  const trigger = title.getByRole("button", { name: "Passage actions" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  const menu = record.getByRole("group", { name: "Passage actions" });
  await menu.getByRole("button", { name: "Collection numbering" }).click();
  const dialog = page.getByRole("dialog", { name: "Collection numbering" });
  await dialog.getByRole("combobox", { name: "Action" }).selectOption({ label: "Collection sort number" });
  await expect(dialog.getByRole("textbox", {name: "Sort number", exact: true})).toHaveValue("30");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(menu).toBeHidden();
});
