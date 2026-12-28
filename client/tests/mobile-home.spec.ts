import { expect, test, type Page } from "@playwright/test";
import { mockGoogle } from "./mock-google";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });

const user = { uid: "reader", name: "Test Reader", handle: "reader", photo: "/static/img/logo2.svg" };
const post = {
  id: 29, kind: "note", status: "published", activity: "post", likeSource: "post",
  author: { handle: "writer", name: "Writer" }, url: "/community/p/29", commentCount: 1,
  excerpt: "What helps you keep a small good deed going?",
  feedHtml: '<a href="/bukhari:6465">Bukhari</a>', activityAt: new Date().toISOString(),
};

async function session(page: Page, signed = false) {
  await mockGoogle(page);
  if (signed) await page.addInitScript(() => sessionStorage.setItem("islamdb-session",
    JSON.stringify({ uid: "reader", token: "fixture" })));
  await page.route("**/api/v1/login/google", route => route.fulfill({ json: { user, userId: user.uid, token: "fixture" } }));
  await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user } }));
  await page.route("**/api/v1/community/me", route => route.fulfill({ json: {
    author: user, subscriptions: [post.author],
  } }));
}

test("guest opens public replies and keeps the selected book and post draft through sign-in", async ({page}) => {
  await session(page);
  await page.route("**/api/v1/community/feed*", route => route.fulfill({ json: {items:[post]} }));
  await page.route("**/api/v1/community/discussion/**", route => route.fulfill({ json: {
    items: [{ id: 2, author: user, html: "<p>A morning routine.</p>" }],
  } }));
  const writes: string[] = [];
  await page.route("**/api/v1/community/posts", route => {
    writes.push(route.request().postDataJSON().markdown);
    return route.fulfill({json:{post:{status:"published",url:"/community/p/30"}}});
  });
  await page.goto("/");
  const home = page.locator(".home-community");
  await expect(home.locator(".home-source")).toHaveAttribute("href","/bukhari:6465");
  await expect(home.locator(".home-reply-preview")).toContainText("A morning routine.");
  await home.getByText("1 reply").tap();
  await expect(home.getByRole("region",{name:"Replies"})).toContainText("A morning routine.");
  await home.getByText("1 reply").tap();
  await home.getByRole("button",{name:"Reply",exact:true}).tap();
  await expect(home.getByRole("button",{name:"Sign in",exact:true})).toBeVisible();
  await home.getByRole("button",{name:"Reply",exact:true}).tap();
  await page.getByLabel("Next book").tap();
  const selected = page.locator('.library-volume[data-position="center"]');
  const destination = await selected.getAttribute("href");
  await home.getByText("What's on your mind?").tap();
  const editor = page.getByLabel("Post text",{exact:true});
  await editor.fill("My reflection");
  await page.getByRole("button",{name:"Sign in to post"}).tap();
  await page.getByRole("button",{name:"Continue with Google"}).click();
  await expect(editor).toContainText("My reflection");
  expect(writes).toEqual([]);
  await page.getByRole("button",{name:"Post",exact:true}).tap();
  await expect(home.getByText("View post")).toHaveAttribute("href","/community/p/30");
  expect(writes).toEqual(["My reflection"]);
  await expect(selected).toHaveAttribute("href",destination!);
  await expect(home.locator(".community-compose-link img")).toHaveAttribute("src",user.photo);
});

test("member ranking, likes and inline replies stay on the selected Community post", async ({page}) => {
  await session(page,true);
  const other = { ...post, id: 30, author: { handle:"other", name:"Other" }, excerpt:"Other question?" };
  await page.route("**/api/v1/community/feed*",route => route.fulfill({json:{items:[
    {...post, id:31, status:"draft"}, {...post,id:32,microinteraction:"revision"},other,post,
  ]}}));
  const replies: object[] = [];
  await page.route("**/api/v1/community/discussion/**", route => {
    expect(new URL(route.request().url()).pathname).toBe("/api/v1/community/discussion/post/29");
    if (route.request().method()==="POST") {
      replies.push({ id: 2, author:user, text:route.request().postDataJSON().markdown });
      return route.fulfill({json:{saved:true}});
    }
    return route.fulfill({json:{items:replies}});
  });
  await page.route("**/api/v1/community/votes/**", route => {
    expect(route.request().url()).toMatch(/votes\/post\/29$/);
    expect(route.request().postDataJSON()).toEqual({direction:"up"});
    return route.fulfill({json:{liked:true,likeCount:1}});
  });
  await page.goto("/");
  const home = page.locator(".home-community");
  await expect(home.locator(".home-question")).toHaveText(post.excerpt);
  const like = home.getByRole("button",{name:"Like",exact:true});
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed","true");
  await home.getByRole("button",{name:"Reply",exact:true}).click();
  const reply = home.getByLabel("Write a reply");
  await reply.fill("I start after Fajr.");
  await home.getByRole("button",{name:"Post",exact:true}).click();
  await expect(home.getByRole("region",{name:"Replies"})).toContainText("I start after Fajr.");
  await expect(home.getByText("1 reply")).toBeVisible();
});

test("daily Quran question links the same ayah as the public reflection and like", async ({page}) => {
  await session(page,true);
  await page.setViewportSize({width:360,height:740});
  await page.route("**/api/v1/community/feed*", route => route.fulfill({json:{items:[post]}}));
  let id: number;
  await page.route("**/api/v1/pages/quran:*", async route => {
    const result = await route.fetch();
    id = (await result.json()).items[0].id;
    return route.fulfill({response:result});
  });
  let answer = "";
  await page.route("**/api/v1/comments/**", route => {
    const req = route.request();
    expect(new URL(req.url()).pathname).toBe("/api/v1/comments/" + id);
    if (req.method() === "POST") answer = req.postDataJSON().text;
    return route.fulfill({json:answer ? [{id:1,user,text:answer}] : []});
  });
  await page.route("**/api/v1/likes/**", route => {
    expect(new URL(route.request().url()).pathname).toBe("/api/v1/likes/" + id);
    const liked = route.request().method() === "POST";
    return route.fulfill({json:{liked,likes:liked ? 1 : 0}});
  });
  await page.goto("/quran");
  const home = page.locator(".home-community");
  await expect(home.getByText("Today’s question")).toBeVisible();
  await expect(home.locator(".home-source")).toHaveAttribute("href",/^\/quran:\d+:\d+$/);
  await expect(home.locator("[lang=ar]")).toHaveAttribute("dir","rtl");
  const like = home.getByLabel("Like source");
  await like.tap();
  await expect(like).toHaveAttribute("aria-pressed","true");
  await home.getByRole("button",{name:"Reply",exact:true}).tap();
  await home.getByLabel("Write a reply").fill("My reflection");
  await home.getByRole("button",{name:"Post",exact:true}).tap();
  await expect(home.getByRole("region",{name:"Replies"})).toContainText("My reflection");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(360);
});

test("desktop and catalog visits leave the community feed unloaded", async ({page}) => {
  await mockGoogle(page);
  let requests = 0;
  await page.route("**/api/v1/community/feed*", route => { requests++; return route.fulfill({json:{items:[]}}); });
  await page.setViewportSize({width:1440,height:900});
  for (const path of ["/","/quran","/books?hadith"]) {
    await page.goto(path);
    // Resizing while still on /quran would correctly load the mobile feed.
    if (path.includes("books")) await page.setViewportSize({width:390,height:844});
    await expect(page.locator(".library-shelf")).toBeVisible();
    await expect(page.locator(".home-community")).toHaveCount(0);
    await expect(page.getByLabel("Toggle book search")).toBeHidden();
  }
  expect(requests).toBe(0);
});
