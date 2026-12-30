import { expect, test, type Page } from "@playwright/test";
import { mockGoogle } from "./mock-google";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });

const user = { uid: "reader", name: "Test Reader", handle: "reader", photo: "/static/img/logo2.svg" };
const post = {
  id: 29, kind: "note", status: "published", activity: "post", likeSource: "post", tags: "hadith",
  author: { handle: "writer", name: "Writer" }, url: "/community/p/29", commentCount: 1,
  excerpt: "I’ve been making time to read after Fajr.",
  feedHtml: '<a href="/bukhari:6465">Bukhari</a>', activityAt: new Date().toISOString(),
};

async function session(page: Page, signed = false) {
  await mockGoogle(page, "unavailable");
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
  await home.getByRole("button",{name:"View comments (1)"}).tap();
  await expect(home.getByRole("region",{name:"Replies"})).toContainText("A morning routine.");
  await home.getByRole("button",{name:"Hide comments"}).tap();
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

test("member votes, reposts and inline replies stay on the latest public post", async ({page}) => {
  await session(page,true);
  const other = { ...post, id: 30, author: { handle:"other", name:"Other" }, excerpt:"Other question?" };
  await page.route("**/api/v1/community/feed*",route => route.fulfill({json:{items:[
    {...post, id:31, status:"draft"}, {...post,id:32,hiddenFromOthers:true},post,other,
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
  const votes: (string | null)[] = [];
  await page.route("**/api/v1/community/votes/**", route => {
    expect(route.request().url()).toMatch(/votes\/post\/29$/);
    const {direction} = route.request().postDataJSON();
    votes.push(direction);
    return route.fulfill({json:{liked:direction==="up",likeCount:Number(direction==="up"),
      disliked:direction==="down",dislikeCount:Number(direction==="down")}});
  });
  const reposts: boolean[] = [];
  await page.route("**/api/v1/community/reposts/**", route => {
    expect(route.request().url()).toMatch(/reposts\/post\/29$/);
    const {reposted} = route.request().postDataJSON();
    reposts.push(reposted);
    return route.fulfill({json:{reposted,repostCount:Number(reposted)}});
  });
  await page.goto("/");
  const home = page.locator(".home-community");
  await expect(home.locator(".home-excerpt")).toHaveText(post.excerpt);
  const like = home.getByRole("button",{name:"Like",exact:true});
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed","true");
  const dislike = home.getByRole("button",{name:"Dislike",exact:true});
  await dislike.tap();
  await expect(dislike).toHaveAttribute("aria-pressed","true");
  await expect(like).toHaveAttribute("aria-pressed","false");
  await dislike.tap();
  await expect(dislike).toHaveAttribute("aria-pressed","false");
  expect(votes).toEqual(["up","down",null]);
  const repost = home.getByRole("button",{name:"Repost",exact:true});
  await repost.tap();
  await expect(repost).toHaveAttribute("aria-pressed","true");
  await repost.tap();
  await expect(repost).toHaveAttribute("aria-pressed","false");
  expect(reposts).toEqual([true,false]);
  await home.getByRole("button",{name:"Reply",exact:true}).click();
  const reply = home.getByLabel("Write a reply");
  await reply.fill("I start after Fajr.");
  await home.getByRole("button",{name:"Post",exact:true}).click();
  await expect(home.getByRole("region",{name:"Replies"})).toContainText("I start after Fajr.");
  await expect(home.getByRole("button",{name:"Reply",exact:true})).toHaveText("1");
  await home.getByRole("button",{name:"Hide comments"}).tap();
  await expect(home.getByRole("button",{name:"View comments (1)"})).toBeVisible();
});

test("both homepages use the Community actions at phone and desktop widths", async ({page}) => {
  await session(page);
  const article = {...post, kind:"article", tags:"tafsir", feedHtml:"", commentCount:0,
    likeCount:0, dislikeCount:0, repostCount:0};
  const reflection = {...article, kind:"comment", activity:"hadiths_comments",
    likeSource:"hadiths_comments", url:"/bukhari:6465#comments"};
  await page.route("**/api/v1/community/feed*", route => route.fulfill({json:{items:[article,reflection]}}));
  await page.route("**/api/v1/community/discussion/**", route => route.fulfill({json:{items:[]}}));
  for (const path of ["/","/quran"]) {
    await page.goto(path);
    const row = page.locator(".home-thread .community-entry-actions");
    const icons = ["Like","Dislike","Reply","Repost"];
    if (path === "/quran") icons.push("Share");
    const buttons = row.locator("button[aria-label]");
    await expect(buttons).toHaveCount(icons.length);
    expect(await buttons.evaluateAll(els => els.map(el => el.ariaLabel))).toEqual(icons);
    const comment = row.getByRole("button",{name:"Add a comment"});
    await expect(comment).toBeVisible();
    for (const width of [320,360,390,393,430,1440]) {
      await page.setViewportSize({width,height:844});
      const boxes = await buttons.evaluateAll(els => els.map(el => el.getBoundingClientRect()));
      const spacing = boxes[1].x - boxes[0].x;
      for (const [i,box] of boxes.entries()) {
        expect(box.x - boxes[0].x).toBeCloseTo(i * spacing, 0);
        expect(box.y).toBe(boxes[0].y);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      if (width >= 360) expect((await comment.boundingBox())!.y).toBe(boxes[0].y);
      expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await comment.click();
    await expect(row.getByRole("button",{name:"Reply"})).toHaveAttribute("aria-expanded","true");
    await row.getByRole("button",{name:"Reply"}).click();
    await expect(comment).toBeVisible();
  }
});

test("mobile reaction counts wrap inside the card and refresh on sign-in", async ({page}) => {
  await session(page);
  let signed = false;
  await page.route("**/api/v1/community/feed*", route => {
    signed = !!route.request().headers().authorization;
    return route.fulfill({json:{items:[{...post, commentCount:123, likeCount:45, dislikeCount:2,
      repostCount:12, liked:signed, reposted:signed}]}});
  });
  await page.route("**/api/v1/community/discussion/**", route =>
    route.fulfill({json:{items:[],hasMore:true,offset:50}}));
  await page.goto("/");
  const row = page.locator(".home-thread .community-entry-actions");
  const toggle = row.getByRole("button",{name:"View comments (123)"});
  await expect(toggle).toBeVisible();
  for (const width of [320,375,390,393,430]) {
    await page.setViewportSize({width,height:844});
    expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(toggle).toHaveCSS("white-space","nowrap");
  }
  const repost = row.getByRole("button",{name:"Repost",exact:true});
  await repost.tap();
  await expect(row.getByText("Sign-in required")).toBeVisible();
  await row.getByRole("button",{name:"sign in",exact:true}).tap();
  await page.getByRole("button",{name:"Continue with Google"}).click();
  await expect(repost).toHaveAttribute("aria-pressed","true");
  await expect(row.getByRole("button",{name:"Like",exact:true})).toHaveAttribute("aria-pressed","true");
  expect(signed).toBe(true);
  await expect(toggle).toBeVisible();
});

test("a revision links to the hadith and keeps replies on the revision", async ({page}) => {
  await session(page);
  const revision = { ...post, microinteraction:"revision", hadithTitle:"Supplication for newlyweds",
    hadithUrl:"/abudawud:2130", hadithRef:"abudawud:2130" };
  await page.route("**/api/v1/community/feed*", route => route.fulfill({json:{items:[revision]}}));
  await page.route("**/api/v1/community/discussion/post/29?offset=0", route => route.fulfill({json:{
    items:[{id:2, author:user, text:"Thank you for the revision."}],
  }}));
  await page.goto("/");
  const card = page.locator(".home-thread");
  await expect(card).toContainText("Writer revised a hadith");
  await expect(card.getByRole("link",{name:/Supplication for newlyweds/})).toHaveAttribute("href",revision.hadithUrl);
  await expect(card).toContainText("Abu Dawud 2130");
  await expect(card).toContainText("Thank you for the revision.");
});

test("a Quran source like uses the public cursor and opens the exact tafsir without reply controls", async ({page}) => {
  await session(page);
  await page.setViewportSize({width:360,height:740});
  const like = { id:34, activity:"hadith_like", kind:"like", author:user,
    title:"Tafsir Mokhtasar — Quran 48:4", sourceRef:"mokhtasar/quran:48:4",
    url:"/quran/tafsir/mokhtasar/quran:48:4", activityAt:post.activityAt };
  const requests: string[] = [];
  await page.route("**/api/v1/community/feed*", route => {
    const query = new URL(route.request().url()).search;
    requests.push(query);
    return route.fulfill({json:query.includes("offset=") ? { items:[{...like,hiddenFromOthers:true,title:"Hidden"},like] }
      : {items:[post], hasMore:true, offset:20, cursor:"next/20"}});
  });
  await page.goto("/quran");
  const card = page.locator(".home-thread");
  await expect(card).toContainText("Test Reader liked a tafsir");
  await expect(card.locator(".home-source")).toHaveAttribute("href",like.url);
  await expect(card.locator(".home-source strong")).toHaveText("Tafsir Mokhtasar");
  await expect(card.locator(".community-entry-actions")).toHaveCount(0);
  expect(requests).toEqual(["?home=1","?offset=20&cursor=next%2F20"]);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(360);
});

test("a public Quran reflection opens the original comments and links to its ayah", async ({page}) => {
  await session(page);
  const reflection = { ...post, activity:"hadiths_comments", kind:"comment", likeSource:"hadiths_comments",
    url:"/quran/translations/quran:31:19#comments", excerpt:"This ayah reminds me to speak gently." };
  await page.route("**/api/v1/community/feed*",route => route.fulfill({json:{items:[reflection]}}));
  await page.route("**/api/v1/community/discussion/**",route => route.fulfill({json:{items:[]}}));
  await page.goto("/quran");
  const card = page.locator(".home-thread");
  await expect(card).toContainText("Writer shared a reflection");
  await expect(card.locator(".home-excerpt")).toHaveAttribute("href",reflection.url);
  await expect(card.locator(".home-source")).toContainText("Quran 31:19");
  await expect(card.locator(".home-source")).toHaveAttribute("href","/quran/translations/quran:31:19");
});

for (const signed of [false, true]) {
  test(`each homepage shows its newest matching post for ${signed ? "members" : "guests"}`, async ({page}) => {
    await session(page, signed);
    const article = { ...post, kind:"article", tags:"", feedHtml:"", excerpt:"An excerpt." };
    const hadith = { ...article, id:41, url:"/community/p/41", title:"Good character",
      category:"Spirituality", tags:"adab, #HaDiTh , character" };
    const tafsir = { ...article, id:42, url:"/community/p/42", title:"A lesson from Luqman",
      category:signed ? "Tafsir" : "", tags:signed ? "" : "study, #TAFSIR" };
    const requests: string[] = [];
    await page.route("**/api/v1/community/feed*", route => {
      requests.push(new URL(route.request().url()).search);
      return route.fulfill({json:{items:[
        {...article, title:"Unrelated", tags:"hadith-history, tafsir-tools", category:"Sciences"},
        {...post, tags:"", feedHtml:"", excerpt:"General post"},
        {...hadith, title:"Private", status:"private"}, {...tafsir, title:"Hidden", hiddenFromOthers:true},
        hadith, tafsir,
        {id:43, kind:"like", activity:"hadith_like", author:user, title:"Older", url:"/quran:2:152"},
      ]}});
    });
    await page.route("**/api/v1/community/discussion/**",route => route.fulfill({json:{items:[]}}));
    for (const [path, expected] of [["/",hadith], ["/quran",tafsir]] as const) {
      await page.goto(path);
      const link = page.locator(".home-thread .home-excerpt");
      await expect(link).toHaveText(expected.title + " — " + expected.excerpt);
      await expect(link).toHaveAttribute("href",expected.url);
    }
    expect(requests).toEqual(["?home=1","?home=1"]);
  });
}

test("Sharh and Quran activity stay on their own readers even with unrelated activity above them", async ({page}) => {
  await session(page);
  const like = { id:46, kind:"like", activity:"hadith_like", author:user, title:"A reading" };
  const sharh = "/sharh/adab-salahi/adab:660";
  const ayah = "/quran:31:19";
  await page.route("**/api/v1/community/feed*",route => route.fulfill({json:{items:[
    {...like, url:"/items/42"}, {...like, url:"/blog/news"}, {...like, url:"/community/p/43"},
    {...like, url:sharh}, {...like, id:47, url:ayah},
  ]}}));
  for (const [path, url] of [["/",sharh], ["/quran",ayah]]) {
    await page.goto(path);
    await expect(page.locator(".home-thread .home-source")).toHaveAttribute("href",url);
  }
});

test("an empty feed leaves just the composer above the shelf", async ({page}) => {
  await session(page);
  await page.route("**/api/v1/community/feed*",route => route.fulfill({json:{items:[]}}));
  await page.goto("/");
  await expect(page.locator(".home-community .community-compose-link")).toBeVisible();
  await expect(page.locator(".home-activity-loading")).toHaveCount(0);
  await expect(page.locator(".home-thread")).toHaveCount(0);
  await expect(page.locator(".home-community")).not.toContainText("question");
  expect((await page.locator(".home-community-slot").boundingBox())!.height).toBeLessThan(160);
});

test("desktop homepages stack Community above the shelf and keep the discussion across resizing", async ({page}) => {
  await session(page);
  await page.setViewportSize({width:1440,height:900});
  let requests = 0;
  await page.route("**/api/v1/community/feed*", route => {
    requests++;
    return route.fulfill({json:{items:[{...post, tags:"topical", category:"Topical", feedHtml:""}]}});
  });
  await page.route("**/api/v1/community/discussion/**",route => route.fulfill({json:{items:[]}}));
  for (const path of ["/","/quran"]) {
    await page.goto(path);
    const card = page.locator(".home-thread");
    await expect(card).toContainText(post.excerpt);
    const compose = page.locator(".home-community .community-compose-link");
    await expect(compose).toBeVisible();
    const button = page.getByLabel("Next book");
    const shelf = page.locator(".library-shelf");
    const composer = (await compose.boundingBox())!;
    const discussion = (await card.boundingBox())!;
    expect(discussion.y).toBeGreaterThanOrEqual(composer.y + composer.height);
    expect(discussion.width).toBeCloseTo(composer.width, 0);
    expect((await shelf.boundingBox())!.y).toBeGreaterThan(discussion.y + discussion.height);
    await expect(page.getByLabel("Toggle book search")).toBeHidden();
    await button.click();
    await expect(shelf.getByRole("status")).toHaveText(/^2 \//);
    await card.getByRole("button",{name:"Reply",exact:true}).click();
    for (const width of [768,390]) {
      await page.setViewportSize({width,height:844});
      await expect(card.getByRole("button",{name:"Sign in",exact:true})).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await page.setViewportSize({width:1440,height:900});
    await expect(card.getByRole("button",{name:"Sign in",exact:true})).toBeVisible();
  }
  expect(requests).toBe(2);
});

test("catalog visits leave the community feed unloaded at all widths", async ({page}) => {
  await mockGoogle(page);
  let requests = 0;
  await page.route("**/api/v1/community/feed*", route => { requests++; return route.fulfill({json:{items:[]}}); });
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:900});
    await page.goto("/books?hadith");
    await expect(page.locator(".library-shelf")).toBeVisible();
    await expect(page.locator(".home-community")).toHaveCount(0);
    await expect(page.getByLabel("Toggle book search")).toBeHidden();
  }
  expect(requests).toBe(0);
});

test("reader-specific Sciences, active discussions and author rotation across visits", async ({page}) => {
  await session(page);
  const article = { ...post, kind:"article", category:"Sciences", feedHtml:"", tags:"" };
  const shared = { ...article, category:"Aqidah", excerpt:"Shared" };
  const science = [
    {...article, tags:"qiraat", excerpt:"Quran readings"},
    {...article, tags:"hadith sciences", excerpt:"Narrator research"},
  ];
  let items: object[] = [shared, ...science];
  await page.route("**/api/v1/community/feed*",route=>route.fulfill({json:{items}}));
  await page.route("**/api/v1/community/discussion/**",route=>route.fulfill({json:{items:[]}}));
  async function check(path: string, expected: string) {
    await page.goto(path);
    await expect(page.locator(".home-thread")).toContainText(expected);
  }
  await check("/", "Narrator research");
  await check("/quran", "Quran readings");
  const comment = {...article, kind:"comment",activity:"comment", parentCategory:"Fiqh", excerpt:"An active thread"};
  items = [...science, comment, shared];
  await check("/", "An active thread");
  items = [shared];
  await check("/quran", "Shared");
  items = [comment, {...post,excerpt:"One"}, {...post,author:user,excerpt:"Two"}];
  await check("/", "Two");
  await check("/", "One");
});

test("History belongs on Hadith and repeated revisions give way to other activity", async ({page}) => {
  await session(page);
  const edit = {...post,microinteraction:"revision",hadithUrl:"/bukhari:1",hadithTitle:"Revision"};
  const history = {kind:"like",activity:"hadith_like",author:user,url:"/history:42",title:"History reading"};
  await page.route("**/api/v1/community/feed*",route=>route.fulfill({json:{items:[edit,history]}}));
  await page.route("**/api/v1/community/discussion/**",route=>route.fulfill({json:{items:[]}}));
  await page.goto("/");
  await expect(page.locator(".home-thread")).toContainText("Revision");
  await page.reload();
  await expect(page.locator(".home-thread")).toContainText("History reading");
});

test("post and article covers share the headline link and collapse on image failure", async ({page}) => {
  await session(page);
  const title = "A long title about the small deeds we can keep doing every day";
  const excerpt = "We can start with a few minutes each morning. ".repeat(5).trim();
  let entry = { ...post, title, excerpt:title + " " + excerpt, feedHtml:"", coverUrl:"/community/media/example" };
  await page.route("**/api/v1/community/feed*",route => route.fulfill({json:{items:[entry]}}));
  await page.route("**/api/v1/community/discussion/**",route => route.fulfill({json:{items:[]}}));
  await page.route("**/api/v1/community/media/example",route => route.fulfill({
    contentType:"image/svg+xml", body:'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"></svg>',
  }));
  const link = page.locator(".home-excerpt");
  for (const path of ["/","/quran"]) {
    await page.goto(path);
    await expect(link).toHaveAttribute("href",post.url);
    await expect(link.locator("strong")).toHaveText(title);
    await expect(link.locator("strong + span")).toHaveText(excerpt);
    const image = link.locator("img");
    await expect(image).toHaveJSProperty("naturalWidth",240);
    await expect(image).toHaveCSS("object-fit","cover");
    const box = (await image.boundingBox())!;
    expect(box.width).toBeCloseTo(box.height,0);
    expect(box.x).toBeGreaterThan((await link.locator("strong").boundingBox())!.x);
    entry = {...entry, kind:"article", tags:"tafsir"};
    await page.setViewportSize({width:320,height:740});
  }
  await page.route("**/api/v1/community/media/example", route => route.abort());
  await page.reload();
  await expect(link).toHaveText(entry.excerpt);
  await expect(link.locator("img")).toHaveCount(0);
  await expect(link).not.toHaveClass(/home-covered/);
});

test("compact homepage reflections keep three lines and full-size action targets", async ({page}) => {
  await session(page);
  await page.setViewportSize({width:376,height:844});
  let url = "/bukhari:6465#comments";
  await page.route("**/api/v1/community/feed*",route => route.fulfill({json:{items:[{
    ...post, url, activity:"hadiths_comments", kind:"comment", likeSource:"hadiths_comments",
    excerpt:"A reflection on today's reading. ".repeat(15),
  }]}}));
  await page.route("**/api/v1/community/discussion/**", route => route.fulfill({json:{items:[]}}));
  for (const path of ["/", "/quran"]) {
    if (path === "/quran") url = "/quran/translations/quran:31:19#comments";
    await page.goto(path);
    const card = page.locator(".home-thread");
    await expect(card.locator(".home-excerpt")).toHaveCSS("-webkit-line-clamp","3");
    await expect(card.locator(".home-excerpt")).toHaveCSS("font-size","15px");
    await expect(card.locator("header .community-avatar")).toHaveCSS("width","30px");
    await expect(card.locator(".community-entry-actions button").last()).toHaveCSS("min-height","44px");
    expect((await card.boundingBox())!.height).toBeLessThan(190);
  }
});
