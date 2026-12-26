import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(
    "Community profile, Following alerts, and publishing at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 880 });
      await page.addInitScript(() => {
        sessionStorage.setItem("sunnah-seen", "1");
        sessionStorage.setItem(
          "islamdb-session",
          JSON.stringify({ uid: "reader", token: "fixture" }),
        );
      });
      let finishPost!: () => void;
      const pendingPost = new Promise<void>((resolve) => {
        finishPost = resolve;
      });
      let author = {
        handle: "reader",
        name: "Reader",
        bio: "",
        followers: 1,
        following: 1,
        posts: 1,
        comments: 0,
      };
      const other = { handle: "writer", name: "Writer", contributions: 5 };
      let subscribed = true,
        unread = true,
        posted = false;
      await page.route("**/api/v1/login/session", (route) =>
        route.fulfill({ json: { user: { uid: "reader" } } }),
      );
      await page.route("**/api/v1/community/**", async (route) => {
        const req = route.request(),
          url = new URL(req.url()),
          path = url.pathname.replace("/api/v1/community", "");
        let data;
        if (path === "/me")
          data = { author, subscriptions: subscribed ? [other] : [] };
        else if (path === "/alerts")
          data = {
            count: unread ? 1 : 0,
            through: "stamp",
            items: unread
              ? [
                  {
                    id: "a",
                    kind: "reply",
                    author: other,
                    title: "A reflection",
                    url: "/community/p/10#comment-2",
                  },
                ]
              : [],
          };
        else if (path === "/alerts/read") {
          expect(req.postDataJSON()).toEqual({ through: "stamp" });
          unread = false;
          data = {};
        } else if (path === "/contributors") data = { contributors: [other] };
        else if (path === "/authors") data = { authors: [other] };
        else if (path === "/me/followers")
          data = { items: [other], hasMore: false };
        else if (path === "/profile/handle-availability")
          data = { handle: author.handle, available: true };
        else if (path === "/profile") {
          expect(req.method()).toBe("PUT");
          expect(req.postDataJSON().photo).toMatch(/^data:image\/png;base64,/);
          author = { ...author, bio: req.postDataJSON().bio };
          data = { author };
        } else if (path === "/authors/writer/follow") {
          subscribed = req.postDataJSON().following;
          data = { following: subscribed, email: false };
        } else if (path === "/posts") {
          expect(req.postDataJSON()).toMatchObject({
            kind: "note",
            markdown: "A new reflection",
            action: "publish",
          });
          await pendingPost;
          posted = true;
          data = { post: { id: 21, status: "pending" } };
        } else if (path === "/feed") {
          const kind = url.searchParams.get("kind"),
            scope = url.searchParams.get("scope");
          const rows =
            scope === "mine" && (kind === "draft" || posted)
              ? [
                  {
                    id: "21",
                    kind: "note",
                    activity: "post",
                    author,
                    title: posted ? "New reflection" : "Draft reflection",
                    status: posted ? "pending" : "draft",
                    activityAt: "2026-11-30T10:00:00Z",
                  },
                ]
              : [];
          data = { items: rows, hasMore: false, offset: rows.length };
        } else return route.abort();
        await route.fulfill({ json: data });
      });
      await page.goto("/community/mine");
      await page
        .getByRole("button", { name: "Edit profile", exact: true })
        .click();
      const profile = page.getByRole("dialog", { name: "Edit profile" });
      await profile
        .getByLabel("Profile picture", { exact: true })
        .setInputFiles({
          name: "avatar.png",
          mimeType: "image/png",
          buffer: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9wAAAABJRU5ErkJggg==",
            "base64",
          ),
        });
      await profile.getByRole("button", { name: "Apply crop" }).click();
      await profile.getByLabel("Bio", { exact: true }).fill("A new bio");
      await expect(profile.locator(".publishing-markdown .cm-gutters")).toHaveCount(0);
      await profile.getByRole("button", { name: "Save profile" }).click();
      await expect(page.getByText("A new bio", { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByText("A new bio", { exact: true })).toBeVisible();
      await page
        .getByRole("button", { name: "1 follower", exact: true })
        .click();
      await expect(
        page.getByRole("dialog").getByRole("link", { name: "Writer" }),
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await page.getByLabel("Filter activity").selectOption("draft");
      await expect(
        page.getByRole("link", { name: "Draft reflection" }),
      ).toHaveAttribute("href", "/community/write?edit=21");
      const sections = page.getByRole("navigation", { name: "Community sections" });
      if (width < 992) {
        const trigger = sections.locator("summary");
        await expect(trigger).toContainText("Feed");
        await trigger.click();
        await page.keyboard.press("Escape");
        await expect(trigger).toBeFocused();
        await trigger.click();
      }
      await sections.getByRole("link", { name: /Following/ }).click();
      await expect(
        page.getByText("Writer replied on A reflection.", { exact: false }),
      ).toBeVisible();
      await expect.poll(() => unread).toBe(false);
      await page
        .getByRole("button", { name: "Unfollow Writer", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: "Follow Writer", exact: true }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Search Contributors" }).click();
      await page
        .getByRole("searchbox", { name: "Name or handle" })
        .fill("writer");
      await expect(
        page.getByRole("dialog").getByRole("link", { name: /Writer/ }),
      ).toHaveAttribute("href", "/community/@writer");
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "What's on your mind?" }).click();
      const post = page.getByRole("textbox", { name: "Post text" });
      await post.fill("a a");
      await post.press("ControlOrMeta+f");
      const find = page.getByRole("dialog", {name:"Find and replace"});
      await find.getByLabel("Find", {exact:true}).fill("a");
      await find.getByLabel("Replace with").fill("x".repeat(5001));
      await find.getByRole("button", {name:"Replace all"}).click();
      await expect(find.getByRole("status")).toHaveText("Replacement could not be applied.");
      await find.getByRole("button", {name:"Close find and replace"}).click();
      await expect(post).toHaveText("a a");
      await post.fill("A new reflection");
      await page.getByRole("button", { name: "Post", exact: true }).click();
      const saving = page
        .getByRole("dialog")
        .getByRole("button", { name: "Saving…" });
      await expect(saving).toBeDisabled();
      await expect(saving).toBeInViewport();
      finishPost();
      await expect(page).toHaveURL(/\/community\/mine$/);
      await expect(
        page.getByRole("link", { name: "New reflection" }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    },
  );
}

test("A wall appends cursor pages, groups activity, and keeps a reply attached to its source", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("sunnah-seen", "1");
    sessionStorage.setItem(
      "islamdb-session",
      JSON.stringify({ uid: "reader", token: "fixture" }),
    );
  });
  const author = { name: "Writer", handle: "writer" },
    article = {
      id: 42,
      kind: "article",
      activity: "post",
      title: "Fixture article",
      likeCount: 0,
      author,
      url: "/community/p/fixture",
      likeSource: "post",
      likeId: 42,
      activityAt: "2026-11-30T09:00:00Z",
    };
  let replied = false,
    liked = false;
  await page.route("**/api/v1/login/session", (r) =>
    r.fulfill({ json: { user: { uid: "reader" } } }),
  );
  await page.route("**/api/v1/community/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace("/api/v1/community", "");
    let data;
    if (path === "/me")
      data = {
        author: { name: "Reader", handle: "reader" },
        subscriptions: [],
      };
    else if (path === "/contributors") data = { contributors: [] };
    else if (path === "/alerts") data = { count: 0, items: [] };
    else if (path === "/feed") {
      if (url.searchParams.has("cursor")) {
        expect(url.searchParams.get("cursor")).toBe("next-page");
        expect(url.searchParams.get("offset")).toBe("12");
        data = { items: [article], offset: 13, hasMore: false };
      } else
        data = {
          items: Array.from({ length: 12 }, (_, id) => ({
            ...article,
            id: id + 1,
            kind: "note",
            microinteraction: "revision",
            hadithUrl: "/bukhari:100",
            hadithTitle: "Revision " + (id + 1),
          })),
          offset: 12,
          cursor: "next-page",
          hasMore: true,
        };
    } else if (path === "/votes/post/42") {
      expect(request.postDataJSON()).toEqual({ direction: "up" });
      liked = true;
      data = { liked, likeCount: 1 };
    } else if (path === "/discussion/post/42")
      data = {
        items: [
          {
            id: 9,
            author,
            likeSource: "comment",
            likeId: 9,
            html: "<p>Parent reflection</p>",
          },
          ...(replied
            ? [
                {
                  id: 10,
                  parentId: 9,
                  author,
                  likeSource: "comment",
                  likeId: 10,
                  html: "<p>My reply</p>",
                },
              ]
            : []),
        ],
        offset: 50,
        hasMore: false,
      };
    else if (path === "/discussion/comment/9") {
      expect(request.postDataJSON()).toEqual({ markdown: "My reply" });
      replied = true;
      data = { saved: true };
    } else return route.abort();
    await route.fulfill({ json: data });
  });
  await page.goto("/community/following");
  const extra = page.locator(".community-activity-overflow");
  await expect(extra.getByText("Revision 12")).toBeHidden();
  await extra.locator(":scope > summary").click();
  await expect(extra.getByText("Revision 12")).toBeVisible();
  await page.getByRole("button", { name: "Load more", exact: true }).click();
  const card = page.locator(".community-wall-entry").filter({
    has: page.getByRole("link", { name: "Fixture article", exact: true }),
  });
  const like = card.getByRole("button", { name: "Like", exact: true });
  await expect(like).toHaveCSS("opacity", "0.55");
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like).toHaveCSS("opacity", "1");
  await card.getByRole("button", { name: "Add a comment" }).click();
  const thread = card.getByRole("region", { name: "Replies" });
  const field = thread.getByRole("textbox", { name: "Write a reply" });
  await expect(field).toBeVisible();
  await expect(thread.locator(".cm-gutters")).toHaveCount(0);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const fieldBox = (await thread.locator(".publishing-markdown").boundingBox())!;
    await expect(field).toBeVisible();
    const threadBox = (await thread.boundingBox())!;
    expect(fieldBox.width).toBeCloseTo(threadBox.width, 0);
    expect((await thread.getByRole("button", { name: "Post", exact: true }).boundingBox())!.y)
      .toBeGreaterThanOrEqual(fieldBox.y + fieldBox.height);
  }
  await thread.getByRole("button", { name: "Reply", exact: true }).click();
  await thread.getByRole("textbox", { name: "Write a reply" }).fill("My reply");
  await thread.getByRole("button", { name: "Post", exact: true }).click();
  await expect(thread.getByText("My reply", { exact: true })).toBeVisible();
  expect(liked && replied).toBe(true);
});

for (const width of [390, 1440]) {
  test("Shared member link opens the profile wall at " + width, async ({ page }, testInfo) => {
    const handle = "author-d44af91bb24697ff";
    const url = "/community/@" + handle;
    await page.setViewportSize({ width, height: 880 });
    await page.goto(url);
    const wall = page.locator(".community-wall-main");
    await expect(wall.getByRole("heading", { name: "Member profile" })).toBeVisible();
    await expect(wall.getByRole("button", { name: "sign in" })).toBeVisible();
    await expect(wall.locator(".community-profile-summary")).toHaveCount(0);

    const author = { handle, name: "Samira Ali", bio: "Reading and reflecting on the Qur’an.", followers: 12, following: 4, posts: 6, comments: 3 };
    await page.addInitScript(() => {
      localStorage.setItem("islamdb-session", JSON.stringify({ uid: "visitor", token: "fixture" }));
      sessionStorage.setItem("sunnah-seen", "1");
    });
    await page.route("**/api/v1/login/session", route => route.fulfill({ json: { user: { uid: "visitor" } } }));
    let following = false;
    let available = true;
    await page.route("**/api/v1/community/**", async route => {
      const request = route.request();
      const { pathname, searchParams } = new URL(request.url());
      let data;
      if (pathname.endsWith("/me")) data = { author: { handle: "visitor" }, subscriptions: following ? [author] : [] };
      else if (pathname.endsWith("/contributors")) data = { contributors: [{ ...author, contributions: 6 }] };
      else if (pathname.endsWith("/follow")) {
        expect(request.postDataJSON()).toEqual({ following: !following });
        following = request.postDataJSON().following;
        data = { following };
      } else if (pathname.endsWith("/authors/" + handle)) {
        if (!available) return route.fulfill({ status: 404, json: { error: "This profile is unavailable." } });
        data = { author: { ...author, followers: author.followers + Number(following) } };
      } else if (pathname.endsWith("/feed")) {
        expect(searchParams.get("author")).toBe(handle);
        expect(searchParams.get("scope")).toBe("everyone");
        data = { items: [{ author, id: 8, activity: "post", kind: "note", status: "published", feedHtml: '<p>Today’s reflection on <a href="/quran/2/152"><strong>gratitude</strong></a>.</p>', url: "/community/p/8" }], hasMore: false };
      } else data = { contributors: [] };
      await route.fulfill({ json: data });
    });
    await page.reload();
    await expect(wall.getByText("@" + handle)).toBeVisible();
    await expect(wall.locator(".community-wall-entry")).toContainText("Today’s reflection on gratitude.");
    const body = wall.locator(".community-wall-entry .community-reading-body");
    const link = body.getByRole("link", { name: "gratitude" });
    await expect(link).toHaveCSS("text-decoration-line", "underline");
    await expect(link).not.toHaveCSS("color", await body.evaluate(el => getComputedStyle(el).color));
    await expect(link.locator("strong")).toBeVisible();
    const follow = wall.getByRole("button", { name: "Follow " + author.name, exact: true });
    const railFollow = page.locator(".community-wall-rail").getByRole("button", { name: "Follow " + author.name, exact: true });
    await expect(follow).toBeVisible();
    await expect(railFollow).toBeVisible();
    for (const property of ["background-color", "border-color", "color", "font-size"]) {
      await expect(follow).toHaveCSS(property, await railFollow.evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property));
    }
    const profile = wall.locator(".community-profile-summary");
    const summaryBox = (await profile.boundingBox())!;
    const actionBox = (await follow.boundingBox())!;
    if (width >= 576) expect(Math.abs(actionBox.x + actionBox.width - summaryBox.x - summaryBox.width)).toBeLessThan(2);
    else expect(actionBox.y).toBeGreaterThan((await profile.locator(".community-profile-counts").boundingBox())!.y);
    await expect(wall.getByRole("button", { name: "Subscribe by email" })).toHaveCount(0);
    await expect(wall.getByRole("button", { name: "Edit profile" })).toHaveCount(0);
    expect(await wall.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await wall.screenshot({ path: testInfo.outputPath("member-profile.png") });
    await follow.click();
    await expect(wall.getByRole("button", { name: "Unfollow " + author.name, exact: true })).toBeVisible();
    await expect(wall.getByText(/13 followers/)).toBeVisible();
    author.bio = "";
    await page.reload();
    const handleText = wall.getByText("@" + handle, { exact: true });
    const counts = wall.getByText(/13 followers/);
    await expect(counts).toBeVisible();
    const handleBox = await handleText.boundingBox();
    const countBox = await counts.boundingBox();
    expect(countBox!.y).toBeGreaterThanOrEqual(handleBox!.y + handleBox!.height);
    await page.screenshot({ path: testInfo.outputPath("member-without-bio.png") });
    await wall.getByRole("button", { name: "Unfollow " + author.name, exact: true }).click();
    await expect(follow).toBeVisible();
    await expect(wall.getByText(/12 followers/)).toBeVisible();
    available = false;
    await page.reload();
    await expect(wall.getByText("This profile is unavailable.")).toBeVisible();
    await expect(wall.locator(".community-wall-entry, .community-profile-summary")).toHaveCount(0);
  });
}
