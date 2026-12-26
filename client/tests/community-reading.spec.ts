import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(
    "Blog archive opens its article and original reflection thread at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(() =>
        sessionStorage.setItem("sunnah-seen", "1"),
      );
      await page.goto("/blog");
      const dest = page
        .locator('a[href*="Iddah"]')
        .filter({ hasText: "The Iddah and the Mourning Period for a Widow" })
        .first();
      await dest.click();
      await expect(
        page.getByRole("heading", {
          name: "The Iddah and the Mourning Period for a Widow",
          level: 1,
        }),
      ).toBeVisible();
      const contents = page.getByRole("navigation", {
        name: "Article contents",
      });
      if (width === 1440) {
        const link = contents.getByRole("link").nth(2);
        await link.click();
        await expect(link).toHaveAttribute("aria-current", "location");
      }
      await expect(page.locator(".unlocked-brand")).toHaveText("Pearls of the Deep");
      await expect(page.locator("article blockquote .notebook-arabic").first()).toHaveCSS("font-family",/Kitab, serif/);
      await page.getByRole("button",{name:"Share",exact:true}).click();
      const sharing=page.getByRole("dialog",{name:"Share",exact:true});
      await expect(sharing.getByText("Adnan (@i.adnan.mukhtar)")).toBeVisible();
      await expect(sharing.getByRole("button",{name:"Post",exact:true})).toHaveCount(0);
      await sharing.getByRole("button",{name:"Close"}).click();
      await page.locator("#comments summary").click();
      await expect(page.getByText("Sign-in required",{exact:true})).toBeVisible();
      const prompt = page.getByRole("status").filter({ hasText: "Sign-in required" });
      await prompt.getByRole("button", { name: "sign in", exact: true }).click({ trial: true });
      await prompt.getByRole("button", { name: "Dismiss" }).click();
      await expect(prompt).toHaveCount(0);
      await expect(page.locator("#comments")).not.toHaveAttribute("open","");
      await page.route("**/api/v1/login/session", r => r.fulfill({json:{user:{uid:"reader"}}}));
      await page.evaluate(()=>localStorage.setItem("islamdb-session",JSON.stringify({uid:"reader",token:"fixture"})));
      const session = page.waitForResponse("**/api/v1/login/session");
      await page.reload();
      await session;
      const threadRequest = page.waitForRequest((r) =>
        new URL(r.url()).pathname.includes("/api/v1/blog-comments/Iddah"),
      );
      await page.locator("#comments summary").click();
      await threadRequest;
      await expect(
        page.locator("#comments").getByRole("textbox", { name: "Write a reply" }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    },
  );
}

test("article edits made during autosave survive publication", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "writer", token: "fixture" }),
    );
  });
  let release!: () => void;
  const pending = new Promise<void>((r) => (release = r));
  let writes: Record<string, any>[] = [];
  await page.route("**/api/v1/community/posts**", async (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    if (writes.length === 1) await pending;
    await route.fulfill({
      json: {
        post: {
          id: 88,
          version: writes.length,
          status: body.action === "publish" ? "published" : "draft",
          url: "/community/p/example",
        },
      },
    });
  });
  await page.route("**/api/v1/pages/community/p/example", (r) =>
    r.fulfill({
      json: {
        id: 88,
        kind: "article",
        title: "Latest title",
        html: "<p>Latest text</p>",
        url: "/community/p/example",
        author: { name: "Writer", handle: "writer" },
      },
    }),
  );
  await page.goto("/community/write?kind=article");
  const workspace = page.getByRole("region", { name: "Publication editor" });
  const editor = workspace.getByRole("textbox", { name: "Article", exact: true });
  await expect(workspace.locator(".cm-lineNumbers")).toBeVisible();
  await workspace.getByRole("button", { name: "Expand article" }).click();
  await expect(workspace.getByRole("button", { name: "Restore article size" })).toHaveAttribute("aria-pressed", "true");
  expect((await workspace.boundingBox())?.width).toBe(390);
  const opened = page.waitForEvent("popup");
  await workspace.getByRole("link", { name: "Markdown help" }).click();
  const help = await opened;
  await expect(help).toHaveURL(/\/help\/markdown$/);
  await help.close();
  await expect(workspace.getByRole("button", { name: "Restore article size" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(workspace.getByRole("button", { name: "Expand article" })).toBeFocused();
  await editor.fill("First text");
  await expect.poll(() => writes.length).toBe(1);
  await editor.fill("Latest text");
  await page.getByLabel("Title", { exact: true }).fill("Latest title");
  release();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toMatchObject({
    markdown: "Latest text",
    title: "Latest title",
    action: "draft",
    version: 1,
  });
  await page.getByRole("button", { name: "Article actions" }).click();
  await expect(page.getByRole("button", { name: "Preview", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page).toHaveURL(/community\/p\/example$/);
  await expect(
    page.getByRole("heading", { name: "Latest title", level: 1 }),
  ).toBeVisible();
  expect(writes.at(-1)).toMatchObject({ action: "publish", version: 2 });
});

test("a post permalink keeps replies attached to the post and parent comment",async({page})=>{
  const path="/community/p/ebd65944-a87b-4f3c-8e9c-37c1e5ec243a";
  const data=await (await page.request.get("/api/v1/pages"+path)).json();
  expect(data.kind).toBe("note");
  const author={name:"Reader",handle:"reader"};
  const comments=[{id:21,html:"<p>Parent reflection</p>",author,likeSource:"comment",likeId:21}];
  await page.addInitScript(()=>{sessionStorage.setItem("sunnah-seen","1");sessionStorage.setItem("islamdb-session",JSON.stringify({uid:"reader",token:"fixture"}));});
  await page.route("**/api/v1/community/posts/"+data.id+"/comments",async route=>{
    if(route.request().method()==="POST"){
      expect(route.request().postDataJSON()).toEqual({markdown:"A nested reply",parentId:21});
      comments.push({...comments[0],id:22,likeId:22,html:"<p>A nested reply</p>",...{parentId:21}});
    }
    await route.fulfill({json:{comments}});
  });
  await page.goto(path+"#comments");
  const section=page.locator("#comments");
  await section.locator("#comment-21").getByRole("button",{name:"Reply",exact:true}).click();
  await section.getByRole("textbox",{name:"Write a reply"}).fill("A nested reply");
  await section.getByRole("button",{name:"Post",exact:true}).click();
  await expect(section.locator("#comment-22")).toHaveText(/A nested reply/);
});

test("article owner can open More actions, edit, and update the same Blog article", async ({page}) => {
  const path="/blog/Iddah%20and%20Mourning";
  const article=await (await page.request.get("/api/v1/pages"+path)).json();
  expect(article.generatedActivity).toBe(false);
  await page.addInitScript(()=>{
    sessionStorage.setItem("sunnah-seen","1");
    sessionStorage.setItem("islamdb-session",JSON.stringify({uid:"author-fixture",token:"fixture"}));
  });
  await page.route("**/api/v1/login/session",route=>route.fulfill({json:{user:{uid:"author-fixture",admin:true}}}));
  await page.route("**/api/v1/community/me",route=>route.fulfill({json:{author:article.author,admin:true}}));
  let updated=false;
  await page.route("**/api/v1/community/posts/"+article.id+"*",async route=>{
    const req=route.request();
    const post={...article,markdown:"Original text",draftTitle:article.title,version:7,status:"published"};
    if(req.method()==="GET"){
      expect(new URL(req.url()).searchParams.get("edit")).toBe("1");
      return route.fulfill({json:{post}});
    }
    expect(req.method()).toBe("PUT");
    expect(req.postDataJSON()).toMatchObject({version:7,action:"publish",markdown:"Revised article text"});
    updated=true;
    return route.fulfill({json:{post:{...post,markdown:"Revised article text",version:8}}});
  });
  await page.goto(path);
  const menu=page.locator("article details").filter({has:page.getByLabel("More actions")});
  // Wait for the signed-in owner controls before opening the server-rendered menu.
  const edit = menu.locator('a[href*="/community/write?post="]');
  await expect(edit).toBeAttached();
  await menu.locator("summary").click();
  await menu.getByRole("link",{name:"Edit article"}).click();
  await expect(page).toHaveURL(new RegExp("/community/write\\?post="+article.id+"$"));
  await expect(page.getByLabel("Title",{exact:true})).toHaveValue(article.title);
  await page.getByRole("textbox", { name: "Article", exact: true }).fill("Revised article text");
  await page.getByRole("button",{name:"Update",exact:true}).click();
  await expect(page).toHaveURL(new RegExp(path+"$"));
  expect(updated).toBe(true);
  await expect(page.locator(".admin-save-toast").getByRole("status")).toHaveText("Saved · Article");
});

test("published article footnotes preview on touch and follow the link on a second tap", async ({browser}) => {
  const context = await browser.newContext({viewport:{width:390,height:850},hasTouch:true});
  try {
    const page = await context.newPage();
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen","1"));
    await page.goto("/blog/yajuj-majuj-gog-and-magog-part-1-yasir-qadhi");
    const marker = page.locator(".community-reading-body .footnote-ref a").first();
    await expect(page.locator("html")).not.toHaveAttribute("data-reader-starting");
    await page.evaluate(() => document.fonts.ready);
    await marker.evaluate(el => el.scrollIntoView({block:"center", behavior:"instant"}));
    await marker.tap();
    const tip = page.getByRole("tooltip");
    await expect(tip).toBeVisible();
    const target = await marker.getAttribute("href");
    await expect(page.locator(target!)).toContainText((await tip.innerText()).trim().slice(0,24));
    await marker.tap();
    await expect(page.locator(":target")).toHaveAttribute("id",target!.slice(1));
    await expect(tip).toHaveCount(0);
  } finally { await context.close(); }
});

for (const width of [390, 1440]) {
  test("Community standalone links show one full preview at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
    await page.goto("/community/p/1938df31-3add-46c9-aa69-a9e3f73e9087");
    const link = page.locator('.community-reading-body a[href="https://hadithunlocked.com/fadail"]');
    await expect(link).toHaveCount(1);
    await expect(link.locator("strong")).toContainText("Fadail al-Aamal");
    await expect(link.locator("span > span")).not.toBeEmpty();
    await expect(link.locator("b")).toContainText("Explore Fadail al-Aamal");
    await link.scrollIntoViewIfNeeded();
    await expect(link.locator("img")).toBeVisible();
    const offset = await link.evaluate(async el => {
      const image = el.querySelector("img")!;
      await image.decode();
      const cover = image.getBoundingClientRect();
      const copy = el.querySelector("span")!.getBoundingClientRect();
      return innerWidth < 768 ? cover.top - copy.top
        : (cover.top + cover.bottom - copy.top - copy.bottom) / 2;
    });
    expect(Math.abs(offset)).toBeLessThan(1);
    await link.evaluate(el => el.style.setProperty("--ux-accent", "rgb(12, 34, 56)"));
    await expect(link.locator("b")).toHaveCSS("color", "rgb(12, 34, 56)");
    expect(await link.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)).toBeTruthy();
  });
}

test("Community links stay usable when metadata fails", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.route("**/community/link-preview?*", route => route.fulfill({ status: 503 }));
  const failed = page.waitForResponse(response => response.url().includes("/community/link-preview?"));
  await page.goto("/community/p/1938df31-3add-46c9-aa69-a9e3f73e9087");
  await failed;
  const link = page.locator(".community-reading-body .community-link-preview a");
  await expect(link).toHaveText("Explore Fadail al-Aamal");
  await expect(link).toHaveAttribute("href", "https://hadithunlocked.com/fadail");
});
